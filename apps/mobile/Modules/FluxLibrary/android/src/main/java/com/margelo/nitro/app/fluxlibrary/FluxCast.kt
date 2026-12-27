package com.margelo.nitro.app.fluxlibrary

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.mediarouter.app.MediaRouteChooserDialogFragment
import androidx.mediarouter.media.MediaRouteSelector
import com.google.android.gms.cast.CastMediaControlIntent
import com.google.android.gms.cast.MediaInfo
import com.google.android.gms.cast.MediaLoadRequestData
import com.google.android.gms.cast.MediaMetadata
import com.google.android.gms.cast.MediaSeekOptions
import com.google.android.gms.cast.framework.CastContext
import com.google.android.gms.cast.framework.CastSession
import com.google.android.gms.cast.framework.SessionManagerListener
import com.margelo.nitro.core.Promise
import com.margelo.nitro.renderer.AndroidHost
import java.net.Inet4Address
import java.util.concurrent.Executors
import org.json.JSONObject

internal object FluxCast : SessionManagerListener<CastSession> {
  private data class Request(val uri: Uri, val title: String, val seconds: Double)
  private val main = Handler(Looper.getMainLooper())
  private val worker = Executors.newSingleThreadExecutor()
  private var cast: CastContext? = null
  private var request: Request? = null
  private var stream: CastFileServer? = null
  private var state = "idle"
  private var error = ""

  private fun onMain(action: () -> String): Promise<String> {
    val promise = Promise<String>()
    main.post {
      try { promise.resolve(action()) }
      catch (error: Exception) { promise.reject(error) }
    }
    return promise
  }

  fun start(source: String, title: String, seconds: Double) = onMain {
    stop()
    val uri = Uri.parse(source)
    require(uri.scheme == "file" || uri.scheme == "content") { "Choose a local MP4 video to cast." }
    val activity = AndroidHost.activity
    val context = activity.applicationContext
    val manager = activity.supportFragmentManager
    check(!manager.isStateSaved) { "Bring Flux to the foreground to cast." }
    val next = Request(uri, title, seconds.coerceAtLeast(0.0))
    val current = CastContext.getSharedInstance(activity)
    cast = current
    request = next
    state = "choosing"
    current.sessionManager.addSessionManagerListener(this, CastSession::class.java)
    worker.execute {
      val outcome = runCatching {
        val resolver = context.contentResolver
        require(resolver.getType(uri) == "video/mp4" || uri.lastPathSegment?.endsWith(".mp4", true) == true ||
          uri.lastPathSegment?.endsWith(".m4v", true) == true) { "Google Cast needs an MP4 or M4V file." }
        CastFileServer(localAddress(context), resolver, uri).apply { start() }
      }
      main.post prepare@{
        if (request !== next) {
          outcome.getOrNull()?.let { abandoned -> worker.execute { abandoned.stop() } }
          return@prepare
        }
        val server = outcome.getOrElse {
          fail(it.message ?: "Could not open the local video.")
          return@prepare
        }
        stream = server
        val connected = current.sessionManager.currentCastSession
        if (connected?.isConnected == true) load(connected)
        else if (!manager.isStateSaved) {
          val selector = current.mergedSelector ?: MediaRouteSelector.Builder()
            .addControlCategory(CastMediaControlIntent.categoryForCast(CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID))
            .build()
          MediaRouteChooserDialogFragment().apply { routeSelector = selector }.show(manager, "FluxCastDevicePicker")
        } else fail("Bring Flux to the foreground to cast.")
      }
    }
    ""
  }

  fun status() = onMain {
    val remote = cast?.sessionManager?.currentCastSession?.remoteMediaClient
    JSONObject().put("state", state).put("error", error)
      .put("seconds", if (state == "playing") (remote?.approximateStreamPosition ?: 0) / 1000.0 else 0.0)
      .put("paused", remote?.isPaused ?: false)
      .toString()
  }

  fun command(command: String, seconds: Double) = onMain {
    if (command == "stop") stop()
    else if (state == "playing") {
      val remote = cast?.sessionManager?.currentCastSession?.remoteMediaClient
      when (command) {
        "play" -> remote?.play()
        "pause" -> remote?.pause()
        "seek" -> remote?.seek(MediaSeekOptions.Builder().setPosition((seconds.coerceAtLeast(0.0) * 1000).toLong()).build())
      }
    }
    ""
  }

  private fun load(session: CastSession) {
    val current = request ?: return
    val server = stream ?: return
    val remote = session.remoteMediaClient ?: run { fail("The TV is not ready."); return }
    state = "connecting"
    val metadata = MediaMetadata(MediaMetadata.MEDIA_TYPE_MOVIE).apply {
      putString(MediaMetadata.KEY_TITLE, current.title)
    }
    val media = MediaInfo.Builder(server.url).setContentType("video/mp4")
      .setStreamType(MediaInfo.STREAM_TYPE_BUFFERED).setMetadata(metadata).build()
    remote.load(MediaLoadRequestData.Builder().setMediaInfo(media).setAutoplay(true)
      .setCurrentTime((current.seconds * 1000).toLong()).build()).setResultCallback { result ->
      if (request === current) {
        if (result.status.isSuccess) state = "playing" else fail("The TV could not play this file.")
      }
    }
  }

  private fun stop() {
    val manager = cast?.sessionManager
    manager?.removeSessionManagerListener(this, CastSession::class.java)
    if (state == "playing" || state == "connecting") manager?.currentCastSession?.remoteMediaClient?.stop()
    cast = null
    request = null
    stream?.let { previous -> worker.execute { previous.stop() } }
    stream = null
    state = "idle"
    error = ""
  }

  private fun fail(message: String) {
    stop()
    state = "failed"
    error = message
  }

  private fun localAddress(context: Context): String {
    val connectivity = context.getSystemService(ConnectivityManager::class.java)
    val network = connectivity.activeNetwork
    val caps = connectivity.getNetworkCapabilities(network)
    require(caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true ||
      caps?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true) {
      "Connect to the same Wi-Fi network as your TV."
    }
    return connectivity.getLinkProperties(network)?.linkAddresses?.map { it.address }
      ?.filterIsInstance<Inet4Address>()?.firstOrNull { !it.isLoopbackAddress }?.hostAddress
      ?: error("No local IP address is available.")
  }

  override fun onSessionStarting(session: CastSession) = Unit
  override fun onSessionStarted(session: CastSession, sessionId: String) = load(session)
  override fun onSessionStartFailed(session: CastSession, error: Int) = fail("Could not connect to the TV.")
  override fun onSessionEnding(session: CastSession) = Unit
  override fun onSessionEnded(session: CastSession, error: Int) = stop()
  override fun onSessionResuming(session: CastSession, sessionId: String) = Unit
  override fun onSessionResumed(session: CastSession, wasSuspended: Boolean) = Unit
  override fun onSessionResumeFailed(session: CastSession, error: Int) = fail("Could not reconnect to the TV.")
  override fun onSessionSuspended(session: CastSession, reason: Int) = fail("The TV disconnected.")
}
