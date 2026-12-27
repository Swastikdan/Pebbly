package com.margelo.nitro.app.fluxlibrary

import android.app.Activity
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.view.HapticFeedbackConstants
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import org.json.JSONArray
import org.json.JSONObject

class HybridFluxLibrary : HybridFluxLibrarySpec() {
  override fun pickWatchlist(): Promise<String> = openDocument(null)
  override fun saveWatchlist(json: String): Promise<String> = openDocument(json)

  private fun openDocument(json: String?): Promise<String> {
    val promise = Promise<String>()
    val intent = Intent(if (json == null) Intent.ACTION_OPEN_DOCUMENT else Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "application/json"
      if (json != null) putExtra(Intent.EXTRA_TITLE, "Pebbly-watchlist.json")
    }
    AndroidHost.activity.runOnUiThread {
      if (document != null) {
        promise.reject(IllegalStateException("A file picker is already open."))
      } else {
        document = promise to json
        try {
          AndroidHost.activity.startActivityForResult(intent, REQUEST_JSON)
        } catch (e: Exception) {
          document = null
          promise.reject(e)
        }
      }
    }
    return promise
  }

  override fun pickFolder(): Promise<String> {
    val activity = AndroidHost.activity
    val promise = Promise<String>()
    synchronized(Pending) {
      Pending.promise?.reject(IllegalStateException("Another folder picker is already open."))
      Pending.promise = promise
    }
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
      addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
      addFlags(Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
    }
    activity.startActivityForResult(intent, REQUEST_FOLDER)
    return promise
  }

  override fun scanFolder(uri: String): Promise<String> = Promise.parallel {
    val tree = Uri.parse(uri)
    val files = JSONArray()
    val rootId = try {
      DocumentsContract.getTreeDocumentId(tree)
    } catch (_: IllegalArgumentException) {
      ""
    }
    if (rootId.isEmpty()) throw IllegalArgumentException("Choose a media folder again.")
    val rootName = queryName(tree, rootId) ?: "Media folder"
    scanChildren(tree, rootId, "", files, 0)
    JSONObject()
      .put("name", rootName)
      .put("uri", uri)
      .put("files", files)
      .toString()
  }

  override fun folderFingerprint(uri: String): Promise<String> = Promise.parallel {
    val tree = Uri.parse(uri)
    val rootId = try {
      DocumentsContract.getTreeDocumentId(tree)
    } catch (_: IllegalArgumentException) {
      ""
    }
    if (rootId.isEmpty()) throw IllegalArgumentException("Choose a media folder again.")
    val state = FingerprintState()
    fingerprintChildren(tree, rootId, "", state, 0)
    state.format()
  }

  override fun deleteVideo(rootUri: String, fileUri: String): Promise<String> = Promise.parallel {
    val root = Uri.parse(rootUri)
    val file = Uri.parse(fileUri)
    val resolver = AndroidHost.context.contentResolver
    require(root.authority == file.authority && DocumentsContract.getTreeDocumentId(root) == DocumentsContract.getTreeDocumentId(file))
    require(DocumentsContract.getDocumentId(file) != DocumentsContract.getTreeDocumentId(root))
    val type = resolver.getType(file)
    val name = resolver.query(file, arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)
      ?.use { if (it.moveToFirst()) it.getString(0) else null }
    require(name != null && type != DocumentsContract.Document.MIME_TYPE_DIR && isVideo(name, type.orEmpty()))
    if (!DocumentsContract.deleteDocument(resolver, file)) error("The storage provider could not delete this file.")
    fileUri
  }

  override fun deleteEmptyFolders(rootUri: String, relativePathsJson: String): Promise<String> = Promise.parallel {
    val root = Uri.parse(rootUri)
    val rootId = try {
      DocumentsContract.getTreeDocumentId(root)
    } catch (_: IllegalArgumentException) {
      ""
    }
    if (rootId.isEmpty()) throw IllegalArgumentException("Choose a media folder again.")
    val input = JSONArray(relativePathsJson)
    val paths = mutableListOf<List<String>>()
    val seen = mutableSetOf<String>()
    for (index in 0 until input.length()) {
      val raw = input.optString(index, "")
      if (raw.isEmpty() || raw.contains('\\')) continue
      val segments = raw.split('/').filter { it.isNotEmpty() }
      if (segments.isEmpty() || segments.any { it == "." || it == ".." }) continue
      val key = segments.joinToString("/")
      if (seen.add(key)) paths.add(segments)
    }
    paths.sortByDescending { it.size }
    val resolver = AndroidHost.context.contentResolver
    val deleted = JSONArray()
    for (segments in paths) {
      var currentId: String? = rootId
      for (segment in segments) {
        val parent = currentId ?: break
        currentId = findChildDirectory(root, parent, segment)
        if (currentId == null) break
      }
      val dirId = currentId ?: continue
      if (dirId == rootId) continue
      if (!isEmptySeriesFolder(root, dirId)) continue
      val dirUri = DocumentsContract.buildDocumentUriUsingTree(root, dirId)
      val removed = runCatching { DocumentsContract.deleteDocument(resolver, dirUri) }.getOrDefault(false)
      if (removed) deleted.put(segments.joinToString("/"))
    }
    deleted.toString()
  }

  override fun discoverServers(): Promise<String> = Promise.parallel { FluxLan.discover() }
  override fun serverCertificate(address: String): Promise<String> = Promise.parallel { FluxLan.certificate(address) }
  override fun trustServer(address: String, fingerprint: String): Promise<String> =
    Promise.parallel { FluxLan.trust(address, fingerprint) }
  override fun requestServer(address: String, options: String): Promise<String> =
    Promise.parallel { FluxLan.request(address, options) }

  override fun requestServerArtwork(address: String, token: String): Promise<ArrayBuffer> =
    Promise.parallel { FluxLan.artwork(address, token) }

  override fun queueDownload(key: String, url: String, token: String, name: String, filename: String, certification: String): Promise<String> =
    Promise.parallel {
      OfflineDownloads.enqueue(AndroidHost.context, key, url, token, name, filename, certification)
      ""
    }

  override fun listDownloads(): Promise<String> = Promise.parallel { OfflineDownloads.list(AndroidHost.context) }

  override fun pauseDownload(key: String): Promise<String> = Promise.parallel {
    OfflineDownloads.pause(AndroidHost.context, key)
    ""
  }

  override fun resumeDownload(key: String): Promise<String> = Promise.parallel {
    OfflineDownloads.resume(AndroidHost.context, key)
  }

  override fun removeDownload(key: String): Promise<String> = Promise.parallel {
    OfflineDownloads.remove(AndroidHost.context, key)
    ""
  }


  override fun startCast(uri: String, title: String, seconds: Double) = FluxCast.start(uri, title, seconds)
  override fun castStatus() = FluxCast.status()
  override fun castCommand(command: String, seconds: Double) = FluxCast.command(command, seconds)

  override fun isOnline(): Boolean {
    val connectivity = AndroidHost.context.getSystemService(ConnectivityManager::class.java)
    return connectivity.getNetworkCapabilities(connectivity.activeNetwork)
      ?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
  }

  override fun installedVersion(): String = AndroidTransfers.installedVersion()
  override fun installedBuild(): Double = AndroidTransfers.installedBuild()
  override fun installUpdate(url: String, sha256: String): Promise<String> = AndroidTransfers.installUpdate(url, sha256)
  override fun updateProgress(): Double = AndroidTransfers.updateProgress()

  override fun haptic(style: String) {
    val activity = runCatching { AndroidHost.activity }.getOrNull() ?: return
    val constant = when (style) {
      "selection" -> HapticFeedbackConstants.CLOCK_TICK
      "longPress" -> HapticFeedbackConstants.LONG_PRESS
      "medium" -> HapticFeedbackConstants.CONTEXT_CLICK
      "toggleOn" -> if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.TOGGLE_ON else HapticFeedbackConstants.CONTEXT_CLICK
      "toggleOff" -> if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.TOGGLE_OFF else HapticFeedbackConstants.CLOCK_TICK
      "success" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.CONTEXT_CLICK
      "error" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
      else -> HapticFeedbackConstants.KEYBOARD_TAP
    }
    activity.runOnUiThread {
      activity.window?.decorView?.performHapticFeedback(constant)
    }
  }

  private fun queryName(uri: Uri, documentId: String): String? {
    val context = AndroidHost.context
    val documentUri = DocumentsContract.buildDocumentUriUsingTree(uri, documentId)
    context.contentResolver.query(
      documentUri,
      arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
      null,
      null,
      null,
    )?.use { cursor ->
      if (cursor.moveToFirst()) return cursor.getString(0)
    }
    return null
  }

  private fun findChildDirectory(tree: Uri, parentId: String, name: String): String? {
    val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId)
    val cursor = AndroidHost.context.contentResolver.query(
      childrenUri,
      arrayOf(
        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_MIME_TYPE,
      ),
      null,
      null,
      null,
    ) ?: return null
    cursor.use {
      while (it.moveToNext()) {
        val childId = it.getString(0) ?: continue
        val childName = it.getString(1) ?: continue
        val mime = it.getString(2) ?: ""
        if (mime == DocumentsContract.Document.MIME_TYPE_DIR && childName == name) {
          return childId
        }
      }
    }
    return null
  }

  private fun isEmptySeriesFolder(tree: Uri, documentId: String): Boolean {
    val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, documentId)
    val cursor = AndroidHost.context.contentResolver.query(
      childrenUri,
      arrayOf(
        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_MIME_TYPE,
      ),
      null,
      null,
      null,
    ) ?: return false
    cursor.use {
      while (it.moveToNext()) {
        val childName = it.getString(0) ?: return false
        val mime = it.getString(1) ?: ""
        if (mime == DocumentsContract.Document.MIME_TYPE_DIR || !childName.startsWith(".")) {
          return false
        }
      }
    }
    return true
  }

  private fun scanChildren(tree: Uri, documentId: String, parent: String, output: JSONArray, depth: Int) {
    if (depth > 24 || output.length() >= 5000) return
    val context = AndroidHost.context
    val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, documentId)
    val cursor = context.contentResolver.query(childrenUri, childColumns, null, null, null)
      ?: error("The storage provider could not list the media folder.")
    cursor.use {
      while (it.moveToNext() && output.length() < 5000) {
        val documentId = it.getString(0) ?: continue
        val name = it.getString(1) ?: continue
        val mime = it.getString(2) ?: ""
        val directory = mime == DocumentsContract.Document.MIME_TYPE_DIR
        if (!directory && !isVideo(name, mime)) continue
        val relative = if (parent.isEmpty()) name else "$parent/$name"
        if (directory) {
          scanChildren(tree, documentId, relative, output, depth + 1)
          continue
        }
        val size = if (it.isNull(3)) 0L else it.getLong(3)
        val modified = if (it.isNull(4)) 0L else it.getLong(4)
        val fileUri = DocumentsContract.buildDocumentUriUsingTree(tree, documentId)
        output.put(
          JSONObject()
            .put("uri", fileUri.toString())
            .put("name", name)
            .put("relativePath", relative)
            .put("size", size)
            .put("modifiedAt", modified),
        )
      }
    }
  }

  private class FingerprintState {
    var count = 0
    var maxModified = 0L
    var sumHash = 0
    var xorHash = 0

    fun record(relativePath: String, size: Long, modifiedAt: Long) {
      val hash = fnv1a32("$relativePath\u0000$size\u0000$modifiedAt")
      count += 1
      sumHash += hash
      xorHash = xorHash xor hash
      if (modifiedAt > maxModified) maxModified = modifiedAt
    }

    fun format(): String =
      "$count:$maxModified:${sumHash.toUInt().toString(16)}:${xorHash.toUInt().toString(16)}"

    private fun fnv1a32(value: String): Int {
      var hash = 0x811c9dc5.toInt()
      for (index in 0 until value.length) {
        hash = (hash xor value[index].code) * 16777619
      }
      return hash
    }
  }

  private fun fingerprintChildren(tree: Uri, documentId: String, parent: String, state: FingerprintState, depth: Int) {
    if (depth > 24 || state.count >= 5000) return
    val context = AndroidHost.context
    val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, documentId)
    val cursor = context.contentResolver.query(childrenUri, childColumns, null, null, null)
      ?: error("The storage provider could not list the media folder.")
    cursor.use {
      while (it.moveToNext() && state.count < 5000) {
        val childId = it.getString(0) ?: continue
        val name = it.getString(1) ?: continue
        val mime = it.getString(2) ?: ""
        val directory = mime == DocumentsContract.Document.MIME_TYPE_DIR
        if (!directory && !isVideo(name, mime)) continue
        val relative = if (parent.isEmpty()) name else "$parent/$name"
        if (directory) {
          fingerprintChildren(tree, childId, relative, state, depth + 1)
          continue
        }
        val size = if (it.isNull(3)) 0L else it.getLong(3)
        val modified = if (it.isNull(4)) 0L else it.getLong(4)
        state.record(relative, size, modified)
      }
    }
  }

  private fun isVideo(name: String, mime: String): Boolean {
    if (mime.startsWith("video/")) return true
    val extension = name.substringAfterLast('.', "").lowercase()
    return extension in videoExtensions
  }

  companion object : HybridFluxLibrarySpec.Companion {
    private val videoExtensions = setOf("mp4", "m4v", "mov", "mkv", "webm", "avi", "ts", "m2ts", "wmv", "flv", "3gp", "3gpp", "3g2", "mpg", "mpeg", "vob", "mts")
    private val childColumns = arrayOf(
      DocumentsContract.Document.COLUMN_DOCUMENT_ID,
      DocumentsContract.Document.COLUMN_DISPLAY_NAME,
      DocumentsContract.Document.COLUMN_MIME_TYPE,
      DocumentsContract.Document.COLUMN_SIZE,
      DocumentsContract.Document.COLUMN_LAST_MODIFIED,
    )
    private const val REQUEST_JSON = 0x51F2
    private var document: Pair<Promise<String>, String?>? = null

    private fun finishDocument(uri: Uri?) {
      val (promise, json) = document ?: return
      document = null
      if (uri == null || uri.scheme != "content") {
        promise.resolve("")
        return
      }
      Thread {
        try {
          val resolver = AndroidHost.context.contentResolver
          if (json == null) {
            val input = requireNotNull(resolver.openInputStream(uri))
            val bytes = java.io.ByteArrayOutputStream()
            input.use {
              val buffer = ByteArray(8192)
              while (true) {
                val count = it.read(buffer)
                if (count < 0) break
                require(bytes.size() + count <= 16 * 1024 * 1024) { "Maximum import size is 16 MB." }
                bytes.write(buffer, 0, count)
              }
            }
            promise.resolve(bytes.toString("UTF-8"))
          } else {
            requireNotNull(resolver.openOutputStream(uri, "wt")).use { it.write(json.toByteArray()) }
            promise.resolve("saved")
          }
        } catch (e: Exception) {
          promise.reject(e)
        }
      }.start()
    }

    private const val REQUEST_FOLDER = 0x51F1
    private object Pending {
      var promise: Promise<String>? = null
    }

    fun installLan(context: android.content.Context) = FluxLan.install(context)

    override fun constructor(): HybridFluxLibrary = HybridFluxLibrary()

    /** Called by MainActivity after the system folder picker returns. */
    @JvmStatic
    fun handleActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
      if (requestCode == REQUEST_JSON) {
        finishDocument(if (resultCode == Activity.RESULT_OK) data?.data else null)
        return
      }
      if (requestCode != REQUEST_FOLDER) return
      val promise = synchronized(Pending) {
        val current = Pending.promise
        Pending.promise = null
        current
      } ?: return
      if (resultCode != Activity.RESULT_OK) {
        promise.resolve("")
        return
      }
      val uri = data?.data
      if (uri == null) {
        promise.resolve("")
        return
      }
      try {
        AndroidHost.context.contentResolver.takePersistableUriPermission(
          uri,
          data.flags and (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION),
        )
      } catch (_: SecurityException) {
        // Some providers do not support persistable permissions.
      }
      promise.resolve(uri.toString())
    }
  }
}
