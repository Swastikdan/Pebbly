package com.margelo.nitro.app.fluxlibrary

import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.URL
import java.security.MessageDigest
import java.util.zip.ZipFile
import javax.net.ssl.HttpsURLConnection

internal object AndroidTransfers {
  private val context get() = AndroidHost.context
  @Volatile private var updatePercent: Int = -1

  fun updateProgress(): Double = updatePercent.toDouble()

  @Suppress("DEPRECATION")
  private fun PackageInfo.buildNumber(): Long =
    if (Build.VERSION.SDK_INT >= 28) longVersionCode else versionCode.toLong()

  fun installedVersion(): String =
    context.packageManager.getPackageInfo(context.packageName, 0).versionName.orEmpty()

  fun installedBuild(): Double =
    context.packageManager.getPackageInfo(context.packageName, 0).buildNumber().toDouble()

  @Suppress("DEPRECATION")
  private fun signingFlags(): Int =
    if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES

  @Suppress("DEPRECATION")
  private fun PackageInfo.signers(): Set<Signature> =
    (if (Build.VERSION.SDK_INT >= 28) signingInfo?.apkContentsSigners else signatures).orEmpty().toSet()

  private fun verifyUpdate(apk: File) {
    val manager = context.packageManager
    val flags = signingFlags()
    val update = manager.getPackageArchiveInfo(apk.path, flags)
      ?: error("Android could not read the downloaded Flux APK.")
    check(update.packageName == context.packageName) { "This APK belongs to a different Flux app." }
    val installed = manager.getPackageInfo(context.packageName, flags)
    check(update.buildNumber() > installed.buildNumber()) { "This APK is older than or matches the installed Flux build." }
    val signers = installed.signers()
    check(signers.isNotEmpty() && update.signers() == signers) {
      "This update uses a different signing certificate than the installed Flux app."
    }
    val minSdk = update.applicationInfo?.minSdkVersion ?: 0
    check(minSdk <= Build.VERSION.SDK_INT) { "This Flux update requires a newer version of Android." }
    val deviceAbis = Build.SUPPORTED_ABIS.toSet()
    ZipFile(apk).use { archive ->
      val abis = archive.entries().asSequence()
        .filter { it.name.startsWith("lib/") && it.name.endsWith(".so") }
        .map { it.name.substringAfter('/').substringBefore('/') }
        .toSet()
      check(abis.isEmpty() || abis.any(deviceAbis::contains)) {
        "This Flux APK does not support your phone’s processor architecture."
      }
    }
  }

  private val checksumPattern = Regex("[a-f0-9]{64}")
  private val rangePattern = Regex("bytes (\\d+)-(\\d+)/(\\d+)")

  private class InterruptedDownload(cause: IOException? = null) : IOException(cause)

  private fun hashFile(file: File, digest: MessageDigest, buffer: ByteArray) {
    file.inputStream().use { input ->
      while (true) {
        val count = input.read(buffer)
        if (count < 0) break
        digest.update(buffer, 0, count)
      }
    }
  }

  private fun MessageDigest.matches(sha256: String): Boolean =
    digest().joinToString("") { "%02x".format(it) } == sha256

  private fun fetchUpdate(url: URL, partial: File, digest: MessageDigest, buffer: ByteArray) {
    var current = url
    val offset = partial.length()
    repeat(6) {
      require(current.protocol == "https" && current.userInfo == null)
      val connection = current.openConnection() as HttpsURLConnection
      connection.instanceFollowRedirects = false
      connection.connectTimeout = 15_000
      connection.readTimeout = 30_000
      connection.setRequestProperty("Accept-Encoding", "identity")
      if (offset > 0L) connection.setRequestProperty("Range", "bytes=$offset-")
      try {
        val status = connection.responseCode
        when (status) {
          in 300..399 -> {
            current = URL(current, connection.getHeaderField("Location") ?: error("Invalid update redirect."))
            return@repeat
          }
          416 -> {
            // A prior connection can close just after the last byte arrives.
            if (offset > 0L && connection.getHeaderField("Content-Range") == "bytes */$offset") return
            check(offset > 0L && partial.delete()) { "Could not restart the update download." }
            digest.reset()
            throw InterruptedDownload()
          }
          408, in 500..599 -> throw InterruptedDownload()
        }
        val append = status == 206 && offset > 0L
        check(status == 200 || append) { "Update download failed (HTTP $status)." }
        val expected = if (append) {
          val range = rangePattern.matchEntire(connection.getHeaderField("Content-Range").orEmpty())
          val start = range?.groupValues?.get(1)?.toLongOrNull()
          val end = range?.groupValues?.get(2)?.toLongOrNull()
          val total = range?.groupValues?.get(3)?.toLongOrNull()
          check(total != null && total > offset && start == offset && end == total - 1) {
            "The update server returned an invalid byte range."
          }
          total
        } else connection.contentLengthLong

        connection.inputStream.use { input ->
          FileOutputStream(partial, append).use { output ->
            if (!append) digest.reset()
            var bytes = if (append) offset else 0L
            if (expected > 0L) updatePercent = ((bytes * 100) / expected).toInt().coerceIn(0, 100)
            while (true) {
              val count = try {
                input.read(buffer)
              } catch (error: IOException) {
                throw InterruptedDownload(error)
              }
              if (count < 0) break
              output.write(buffer, 0, count)
              digest.update(buffer, 0, count)
              bytes += count
              if (expected > 0L) updatePercent = ((bytes * 100) / expected).toInt().coerceIn(0, 100)
            }
            if (bytes == 0L || (expected >= 0L && bytes != expected)) throw InterruptedDownload()
          }
        }
        return
      } catch (error: SocketException) {
        throw InterruptedDownload(error)
      } catch (error: SocketTimeoutException) {
        throw InterruptedDownload(error)
      } finally {
        connection.disconnect()
      }
    }
    error("The update was redirected too many times.")
  }

  @Synchronized
  private fun downloadUpdate(url: String, sha256: String): File {
    require(checksumPattern.matches(sha256))
    val source = URL(url)
    require(source.protocol == "https" && source.host == "github.com" && source.userInfo == null &&
      source.path.startsWith("/Swastikdan/Pebbly-Flux/releases/download/"))
    val directory = File(context.cacheDir, "updates").apply { mkdirs() }
    val apk = File(directory, "Flux-Android-$sha256.apk")
    val partial = File(directory, "Flux-Android-$sha256.part.apk")
    val buffer = ByteArray(64 * 1024)
    val digest = MessageDigest.getInstance("SHA-256")
    if (apk.isFile) {
      hashFile(apk, digest, buffer)
      if (digest.matches(sha256)) {
        updatePercent = 100
        verifyUpdate(apk)
        return apk
      }
    }
    directory.listFiles()?.forEach { file ->
      if (file != partial && (file.name.endsWith(".part.apk") || file.extension == "part")) file.delete()
    }

    updatePercent = 0
    if (partial.isFile) hashFile(partial, digest, buffer)
    for (attempt in 1..3) {
      try {
        fetchUpdate(source, partial, digest, buffer)
        break
      } catch (error: InterruptedDownload) {
        if (attempt == 3) throw IOException("The update download was interrupted. Tap Install update to retry.", error)
        Thread.sleep(500L * attempt)
      }
    }
    if (!digest.matches(sha256)) {
      partial.delete()
      error("APK checksum verification failed.")
    }
    updatePercent = 100
    check(partial.renameTo(apk)) { "Could not stage the update." }
    directory.listFiles()?.forEach { file ->
      if (file.extension == "apk" && file != apk) file.delete()
    }
    verifyUpdate(apk)
    return apk
  }

  fun installUpdate(url: String, sha256: String): Promise<String> {
    val result = Promise<String>()
    updatePercent = -1
    Promise.parallel {
      if (!context.packageManager.canRequestPackageInstalls()) {
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")) to "permission"
      } else {
        try {
          val apk = downloadUpdate(url, sha256)
          val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", apk)
          Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          } to "installer"
        } finally {
          updatePercent = -1
        }
      }
    }.then { (intent, status) ->
      try {
        val activity = AndroidHost.activity
        activity.runOnUiThread {
          try {
            activity.startActivity(intent)
            result.resolve(status)
          } catch (error: Exception) {
            result.reject(error)
          }
        }
      } catch (error: Exception) {
        result.reject(error)
      }
    }.catch(result::reject)
    return result
  }
}
