package com.margelo.nitro.app.fluxvideo

import android.app.PendingIntent
import android.app.PictureInPictureParams
import android.app.RemoteAction
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Rect
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Rational
import android.view.ViewGroup
import androidx.core.app.PictureInPictureModeChangedInfo
import androidx.core.content.ContextCompat
import androidx.core.util.Consumer
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.media3.common.C
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.ui.PlayerView
import androidx.media3.ui.SubtitleView
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.math.roundToInt

interface PlaybackHost {
  var onVideoScale: ((Float) -> Unit)?
  var onPlaybackUserLeaveHint: (() -> Unit)?
}

class HybridFluxVideo
private constructor(
  private val playerView: PlayerView,
  private val player: ExoPlayer,
  private val selector: SubtitleSelector,
  private val renderers: SubtitleRenderers,
  private val httpFactory: DefaultHttpDataSource.Factory,
  override val nativeState: ViewState,
) : HybridFluxVideoSpec(), NativeView, ViewOperations by nativeState {
  private val handler = Handler(Looper.getMainLooper())
  private val progressListeners = mutableSetOf<Callback<(Double, Double) -> Unit>>()
  private val endedListeners = mutableSetOf<Callback<() -> Unit>>()
  private var sourceListener: Player.Listener? = null
  private var lastRate = 1.0
  private val activity = AndroidHost.activity
  private val supportsPip =
    activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
  private var backgroundPlay = false
  private var playbackEvent: Callback<(String) -> Unit>? = null

  private val pipAction = "${activity.packageName}.PIP_CONTROL"
  private val pipReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (!activity.isInPictureInPictureMode || intent.action != pipAction) return
      when (intent.getIntExtra("control", -1)) {
        PLAY -> {
          if (player.playbackState == Player.STATE_ENDED) seekTo(0.0)
          play()
          playbackEvent?.callOnUI("playing")
        }
        PAUSE -> {
          pause()
          playbackEvent?.callOnUI("paused")
        }
        REWIND -> seekTo(player.currentPosition / 1000.0 - 10)
        FORWARD -> seekTo(player.currentPosition / 1000.0 + 10)
      }
    }
  }

  private fun pipControl(control: Int, icon: Int, label: String): RemoteAction {
    val intent = Intent(pipAction).setPackage(activity.packageName).putExtra("control", control)
    val action = PendingIntent.getBroadcast(activity, control, intent, PendingIntent.FLAG_IMMUTABLE)
    return RemoteAction(Icon.createWithResource("android", icon), label, label, action)
  }

  private val pictureInPictureListener = Consumer<PictureInPictureModeChangedInfo> { info ->
    applyZoom(if (info.isInPictureInPictureMode) 1f else zoom)
    playbackEvent?.callOnUI(if (info.isInPictureInPictureMode) "entered" else "exited")
  }
  private val userLeaveListener: () -> Unit = {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S && canEnterPictureInPicture()) {
      // The system can still deny PiP for this app or during an activity transition.
      runCatching { activity.enterPictureInPictureMode(pictureInPictureParams()) }
    }
  }
  private val playbackLifecycle = object : DefaultLifecycleObserver {
    override fun onPause(owner: LifecycleOwner) {
      if (backgroundPlay) BackgroundAudioService.start(activity, player)
    }

    override fun onResume(owner: LifecycleOwner) {
      BackgroundAudioService.stop(activity, player)
    }

    override fun onDestroy(owner: LifecycleOwner) {
      releasePlayback()
    }

    override fun onStop(owner: LifecycleOwner) {
      // The activity stays started while its PiP window is visible.
      if (!backgroundPlay) {
        player.pause()
        playbackEvent?.callOnUI("paused")
      }
    }
  }

  private fun canPlayNow() =
    backgroundPlay || activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)

  private fun canEnterPictureInPicture() =
    supportsPip && playerView.isAttachedToWindow && player.playWhenReady &&
      (player.playbackState == Player.STATE_READY || player.playbackState == Player.STATE_BUFFERING) &&
      player.currentTracks.isTypeSelected(C.TRACK_TYPE_VIDEO)

  private fun pictureInPictureParams(): PictureInPictureParams {
    val builder = PictureInPictureParams.Builder()
    val ended = player.playbackState == Player.STATE_ENDED
    val seekable = !ended && player.isCurrentMediaItemSeekable
    builder.setActions(buildList {
      if (seekable) add(pipControl(REWIND, android.R.drawable.ic_media_rew, "Back 10 seconds"))
      if (player.playWhenReady && !ended) {
        add(pipControl(PAUSE, android.R.drawable.ic_media_pause, "Pause"))
      } else {
        add(pipControl(PLAY, android.R.drawable.ic_media_play, if (ended) "Replay" else "Play"))
      }
      if (seekable) add(pipControl(FORWARD, android.R.drawable.ic_media_ff, "Forward 10 seconds"))
    })
    val size = player.videoSize
    if (size.height > 0 && size.width > 0) {
      val aspect = (size.width.toFloat() * size.pixelWidthHeightRatio / size.height).coerceIn(0.42f, 2.39f)
      builder.setAspectRatio(Rational((aspect * 1000).roundToInt(), 1000))
    }
    val bounds = Rect()
    if (playerView.videoSurfaceView?.getGlobalVisibleRect(bounds) == true) {
      builder.setSourceRectHint(bounds)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      builder.setAutoEnterEnabled(canEnterPictureInPicture())
    }
    return builder.build()
  }

  private fun updatePictureInPicture() {
    if (supportsPip && (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S || activity.isInPictureInPictureMode)) {
      activity.setPictureInPictureParams(pictureInPictureParams())
    }
  }

  override fun configureBackgroundPlayback(enabled: Boolean, onEvent: Callback<(String) -> Unit>) {
    backgroundPlay = enabled
    playbackEvent = onEvent
    updatePictureInPicture()
  }

  private val tick = object : Runnable {
    override fun run() {
      if (progressListeners.isEmpty()) return
      val position = if (player.currentPosition > 0) player.currentPosition / 1000.0 else 0.0
      val duration = if (player.duration > 0) player.duration / 1000.0 else 0.0
      for (listener in progressListeners.toList()) {
        listener.callOnUI(position, duration)
      }
      if (progressListeners.isNotEmpty()) handler.postDelayed(this, 250)
    }
  }

  private val playerListener = object : Player.Listener {
    override fun onEvents(player: Player, events: Player.Events) {
      if (events.containsAny(Player.EVENT_CUES, Player.EVENT_TRACKS_CHANGED)) {
        renderers.syncMirror(player, selector.secondary)
      }
      playerView.keepScreenOn = player.playWhenReady &&
        (player.playbackState == Player.STATE_READY || player.playbackState == Player.STATE_BUFFERING)
      if (events.containsAny(
        Player.EVENT_PLAY_WHEN_READY_CHANGED, Player.EVENT_PLAYBACK_STATE_CHANGED,
        Player.EVENT_TRACKS_CHANGED, Player.EVENT_VIDEO_SIZE_CHANGED, Player.EVENT_TIMELINE_CHANGED,
      )) updatePictureInPicture()
    }

    override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
      if (backgroundPlay && !activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
        if (playWhenReady) BackgroundAudioService.start(activity, player)
        else playbackEvent?.callOnUI("paused")
      }
    }

    override fun onPlaybackStateChanged(playbackState: Int) {
      if (playbackState == Player.STATE_ENDED) {
        for (listener in endedListeners.toList()) listener.callOnUI()
      }
    }
  }

  init {
    nativeState.bind(this)
    player.addListener(playerListener)
    activity.lifecycle.addObserver(playbackLifecycle)
    if (supportsPip) {
      ContextCompat.registerReceiver(activity, pipReceiver, IntentFilter(pipAction), ContextCompat.RECEIVER_NOT_EXPORTED)
      activity.addOnPictureInPictureModeChangedListener(pictureInPictureListener)
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
        (activity as? PlaybackHost)?.onPlaybackUserLeaveHint = userLeaveListener
      }
    }
  }

  override fun load(
    source: String,
    headersJson: String,
    startAt: Double,
    rate: Double,
    muted: Boolean,
    paused: Boolean,
    onState: Callback<(String) -> Unit>,
  ) {
    val uri = if (source.startsWith("/")) Uri.fromFile(File(source)) else Uri.parse(source)
    val headers = runCatching {
      val json = JSONObject(headersJson.ifBlank { "{}" })
      buildMap {
        for (key in json.keys()) put(key, json.getString(key))
      }
    }.getOrDefault(emptyMap())
    sourceListener?.let(player::removeListener)
    selector.reset()
    httpFactory.setDefaultRequestProperties(headers)
    player.setSeekParameters(SeekParameters.EXACT)
    player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
      .clearOverridesOfType(C.TRACK_TYPE_AUDIO)
      .clearOverridesOfType(C.TRACK_TYPE_TEXT)
      .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
      .build()
    player.setMediaItem(MediaItem.fromUri(uri), (startAt.coerceAtLeast(0.0) * 1000).toLong())
    sourceListener = object : Player.Listener {
      override fun onTracksChanged(tracks: androidx.media3.common.Tracks) {
        if (sourceListener === this) onState.callOnUI("tracks")
      }

      override fun onPlaybackStateChanged(playbackState: Int) {
        if (sourceListener !== this) return
        when (playbackState) {
          Player.STATE_READY -> {
            val tracks = player.currentTracks
            val unsupported = listOf(C.TRACK_TYPE_VIDEO, C.TRACK_TYPE_AUDIO).any { type ->
              tracks.containsType(type) && !tracks.isTypeSupported(type)
            }
            onState.callOnUI(when {
              unsupported -> "unsupported"
              player.isCurrentMediaItemSeekable -> "ready"
              else -> "unseekable"
            })
          }
          Player.STATE_BUFFERING -> onState.callOnUI("buffering")
        }
      }

      override fun onPlayerError(error: PlaybackException) {
        if (sourceListener === this) onState.callOnUI("error")
      }
    }.also(player::addListener)
    lastRate = rate.coerceIn(0.25, 4.0)
    player.setPlaybackSpeed(lastRate.toFloat())
    player.volume = if (muted) 0f else 1f
    player.prepare()
    player.playWhenReady = !paused && canPlayNow()
  }

  override fun play() {
    player.playWhenReady = canPlayNow()
    player.setPlaybackSpeed(lastRate.toFloat())
  }

  override fun pause() {
    player.playWhenReady = false
  }

  override fun seekTo(seconds: Double) {
    if (seconds > 0 && !player.isCurrentMediaItemSeekable) return
    val duration = player.duration
    val target = if (duration > 0) {
      (seconds.coerceIn(0.0, duration / 1000.0) * 1000).toLong()
    } else {
      (maxOf(0.0, seconds) * 1000).toLong()
    }
    player.setSeekParameters(SeekParameters.EXACT)
    player.seekTo(target)
  }

  override fun previewSeek(seconds: Double) {
    if (!player.isCurrentMediaItemSeekable) return
    player.setSeekParameters(SeekParameters.CLOSEST_SYNC)
    player.seekTo((seconds.coerceAtLeast(0.0) * 1000).toLong())
  }

  override fun setRate(rate: Double) {
    lastRate = rate.coerceIn(0.25, 4.0)
    player.setPlaybackSpeed(lastRate.toFloat())
  }

  override fun setMuted(muted: Boolean) {
    player.volume = if (muted) 0f else 1f
  }

  override fun setFullscreen(landscape: Boolean) {
    if (activity.isFinishing || activity.isDestroyed) return
    activity.requestedOrientation = if (landscape) {
      ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
    } else {
      ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
    }
    val controller = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
    if (landscape) {
      controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      controller.hide(WindowInsetsCompat.Type.systemBars())
    } else {
      controller.show(WindowInsetsCompat.Type.systemBars())
    }
  }

  private var zoom = 1f

  private fun applyZoom(scale: Float) {
    val surface = playerView.videoSurfaceView ?: return
    // Let the video grow past its fitted frame without scaling captions or controls.
    (surface.parent as? ViewGroup)?.clipChildren = false
    surface.scaleX = scale
    surface.scaleY = scale
  }

  private val scaleVideo: (Float) -> Unit = { factor ->
    zoom = (zoom * factor).coerceIn(0.5f, 4f)
    applyZoom(zoom)
  }

  override fun setZoomEnabled(enabled: Boolean) {
    val host = activity as? PlaybackHost ?: return
    if (enabled) host.onVideoScale = scaleVideo
    else if (host.onVideoScale === scaleVideo) host.onVideoScale = null
  }

  override fun setSubtitlePreview(enabled: Boolean) {
    val alpha = if (enabled) 0f else 1f
    playerView.subtitleView?.alpha = alpha
    renderers.secondary.alpha = alpha
  }

  override fun setResizeMode(mode: String) {
    zoom = 1f
    applyZoom(zoom)
    playerView.resizeMode = when (mode) {
      "cover" -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
      "fill" -> AspectRatioFrameLayout.RESIZE_MODE_FILL
      else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
    }
  }

  override fun addOnProgressListener(
    listener: Callback<(Double, Double) -> Unit>
  ): ListenerSubscription {
    val wasIdle = progressListeners.isEmpty()
    progressListeners.add(listener)
    if (wasIdle) handler.post(tick)
    val remove: Callback<() -> Unit> = Callback.native {
      progressListeners.remove(listener)
      if (progressListeners.isEmpty()) handler.removeCallbacks(tick)
      Unit
    }
    return ListenerSubscription(remove)
  }

  override fun addOnEndedListener(listener: Callback<() -> Unit>): ListenerSubscription {
    endedListeners.add(listener)
    val remove: Callback<() -> Unit> = Callback.native {
      endedListeners.remove(listener)
      Unit
    }
    return ListenerSubscription(remove)
  }

  private var released = false

  override fun releasePlayback() {
    if (released) return
    released = true
    setZoomEnabled(false)
    activity.lifecycle.removeObserver(playbackLifecycle)
    playbackEvent = null
    if (supportsPip) {
      activity.unregisterReceiver(pipReceiver)
      activity.removeOnPictureInPictureModeChangedListener(pictureInPictureListener)
      val host = activity as? PlaybackHost
      if (host?.onPlaybackUserLeaveHint === userLeaveListener) host.onPlaybackUserLeaveHint = null
      val params = PictureInPictureParams.Builder().setActions(emptyList())
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) params.setAutoEnterEnabled(false)
      if (!activity.isFinishing && !activity.isDestroyed) activity.setPictureInPictureParams(params.build())
    }
    handler.removeCallbacks(tick)
    progressListeners.clear()
    endedListeners.clear()
    sourceListener?.let(player::removeListener)
    sourceListener = null
    player.removeListener(playerListener)
    playerView.keepScreenOn = false
    playerView.player = null
    if (backgroundPlay && !activity.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) &&
      BackgroundAudioService.detach(player)) return
    BackgroundAudioService.stop(activity, player)
    player.release()
  }

  private fun trackType(kind: String) = if (kind == "audio") C.TRACK_TYPE_AUDIO else C.TRACK_TYPE_TEXT

  private fun tracks(kind: String) = player.currentTracks.groups
    .filter { it.type == trackType(kind) }
    .flatMap { group -> (0 until group.length).filter { group.isTrackSupported(it) }.map { group to it } }

  override fun getTracks(): String {
    val result = JSONObject()
    for (kind in listOf("audio", "text")) {
      val entries = JSONArray()
      tracks(kind).forEach { (group, track) ->
        val format = group.getTrackFormat(track)
        entries.put(JSONObject()
          .put("label", format.label)
          .put("language", format.language)
          .put("languageName", format.language?.let {
            val locale = java.util.Locale.forLanguageTag(it.replace('_', '-'))
            locale.getDisplayLanguage(java.util.Locale.ENGLISH)
              .takeUnless { name -> name == locale.language || locale.language in listOf("", "und", "zxx", "mul") }
          })
          .put("selected", group.isTrackSelected(track)))
      }
      result.put(kind, entries)
    }
    val second = selector.secondary
    result.put("secondaryIndex", tracks("text").indexOfFirst { (group, index) ->
      second?.group == group.mediaTrackGroup && second.index == index
    })
    return result.toString()
  }

  override fun setSubtitlePosition(percent: Double) {
    playerView.subtitleView?.setBottomPaddingFraction(percent.coerceIn(0.0, 90.0).toFloat() / 100f)
  }

  override fun setSubtitleStyle(preset: String, sizePercent: Double) {
    applyStyle(playerView.subtitleView ?: return, preset, sizePercent)
  }

  override fun setSecondarySubtitleStyle(topPercent: Double, preset: String, sizePercent: Double) {
    renderers.topPercent = topPercent
    applyStyle(renderers.secondary, preset, sizePercent)
  }

  private fun applyStyle(view: SubtitleView, preset: String, sizePercent: Double) {
    val style = when (preset) {
      "white-transparent" -> CaptionStyleCompat(
        Color.WHITE, Color.TRANSPARENT, Color.TRANSPARENT,
        CaptionStyleCompat.EDGE_TYPE_DROP_SHADOW, Color.BLACK, null
      )
      "black-transparent" -> CaptionStyleCompat(
        Color.BLACK, Color.TRANSPARENT, Color.TRANSPARENT,
        CaptionStyleCompat.EDGE_TYPE_OUTLINE, 0xCCFFFFFF.toInt(), null
      )
      "white-box" -> CaptionStyleCompat(
        Color.WHITE, 0xCC000000.toInt(), Color.TRANSPARENT,
        CaptionStyleCompat.EDGE_TYPE_NONE, Color.TRANSPARENT, null
      )
      "black-white" -> CaptionStyleCompat(
        Color.BLACK, 0xE6FFFFFF.toInt(), Color.TRANSPARENT,
        CaptionStyleCompat.EDGE_TYPE_NONE, Color.TRANSPARENT, null
      )
      "yellow-transparent" -> CaptionStyleCompat(
        0xFFFFD54F.toInt(), Color.TRANSPARENT, Color.TRANSPARENT,
        CaptionStyleCompat.EDGE_TYPE_DROP_SHADOW, Color.BLACK, null
      )
      else -> null
    }
    if (style == null) {
      view.setApplyEmbeddedStyles(true)
      view.setUserDefaultStyle()
    } else {
      view.setApplyEmbeddedStyles(false)
      view.setStyle(style)
    }
    val clamped = sizePercent.coerceIn(75.0, 225.0).toFloat()
    if (clamped == 100f) {
      view.setApplyEmbeddedFontSizes(true)
      view.setUserDefaultTextSize()
    } else {
      view.setApplyEmbeddedFontSizes(false)
      view.setFractionalTextSize(SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * (clamped / 100f))
    }
  }

  override fun selectTrack(kind: String, index: Double) {
    val type = trackType(kind)
    val track = tracks(kind).getOrNull(index.toInt())
    if (type == C.TRACK_TYPE_TEXT) {
      selector.select(kind == "secondary", track?.let {
        SubtitleSelector.Track(it.first.mediaTrackGroup, it.second)
      })
      renderers.syncMirror(player, selector.secondary)
      return
    }
    val builder = player.trackSelectionParameters.buildUpon()
      .clearOverridesOfType(type)
    if (track != null) builder.setOverrideForType(TrackSelectionOverride(track.first.mediaTrackGroup, track.second))
    player.trackSelectionParameters = builder.build()
  }

  companion object : HybridFluxVideoSpec.Companion {
    private const val PLAY = 1
    private const val PAUSE = 2
    private const val REWIND = 3
    private const val FORWARD = 4

    override fun constructor(): HybridFluxVideo {
      val context = AndroidHost.context
      BackgroundAudioService.stopPrevious(context)
      val httpFactory = DefaultHttpDataSource.Factory().setAllowCrossProtocolRedirects(true)
      val selector = SubtitleSelector(context)
      val renderers = SubtitleRenderers(context)
      val player = ExoPlayer.Builder(context, renderers.setEnableDecoderFallback(true))
        .setTrackSelector(selector)
        .setMediaSourceFactory(DefaultMediaSourceFactory(
          DefaultDataSource.Factory(context, httpFactory),
          LocalExtractorsFactory(context.contentResolver),
        ))
        .build()
      val view = PlayerView(context)
      view.useController = false
      view.resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM
      view.player = player
      view.addView(renderers.secondary, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
      return HybridFluxVideo(view, player, selector, renderers, httpFactory, ViewState(view))
    }
  }
}
