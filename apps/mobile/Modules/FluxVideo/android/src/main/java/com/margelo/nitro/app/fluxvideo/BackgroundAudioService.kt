package com.margelo.nitro.app.fluxvideo

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.session.MediaSession
import android.media.session.PlaybackState
import androidx.media3.common.Player

/** Keep the same decoder and position when Android removes the PiP activity. */
class BackgroundAudioService : Service() {
  private lateinit var session: MediaSession

  override fun onBind(intent: Intent?) = null

  override fun onCreate() {
    super.onCreate()
    session = MediaSession(this, "Flux")
    session.setCallback(object : MediaSession.Callback() {
      override fun onStop() = stopPlayback()
      override fun onPause() = stopPlayback()
    })
    session.setPlaybackState(PlaybackState.Builder()
      .setActions(PlaybackState.ACTION_STOP or PlaybackState.ACTION_PAUSE)
      .setState(PlaybackState.STATE_PLAYING, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
      .build())
    session.isActive = true
    val channel = "background_audio"
    getSystemService(NotificationManager::class.java).createNotificationChannel(
      NotificationChannel(channel, "Background audio", NotificationManager.IMPORTANCE_LOW)
    )
    val stop = PendingIntent.getService(this, 0,
      Intent(this, BackgroundAudioService::class.java).setAction(STOP), PendingIntent.FLAG_IMMUTABLE)
    startForeground(4201, Notification.Builder(this, channel)
      .setSmallIcon(android.R.drawable.ic_media_play)
      .setContentTitle("Flux")
      .setContentText("Playing in background")
      .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken).setShowActionsInCompactView(0))
      .addAction(Notification.Action.Builder(null, "Stop", stop).build())
      .setOngoing(true)
      .build())
  }

  private fun stopPlayback() {
    current?.pause()
    stopSelf()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == STOP || current == null) stopPlayback()
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    session.release()
    super.onDestroy()
  }

  companion object {
    private const val STOP = "app.flux.STOP_AUDIO"
    private var current: Player? = null
    private var detached = false
    private var listener: Player.Listener? = null

    fun start(context: Context, player: Player) {
      if (current === player || !player.playWhenReady || player.playbackState == Player.STATE_ENDED) return
      current?.let { stop(context, it) }
      val app = context.applicationContext
      val intent = Intent(app, BackgroundAudioService::class.java)
      // Android may deny foreground service starts during a transition.
      if (runCatching { app.startForegroundService(intent) }.getOrNull() == null) return
      current = player
      listener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) {
          if (!player.playWhenReady || player.playbackState == Player.STATE_ENDED ||
            player.playbackState == Player.STATE_IDLE) stop(app, player)
        }
      }.also(player::addListener)
    }

    fun detach(player: Player): Boolean {
      if (current !== player) return false
      detached = true
      return true
    }

    fun stop(context: Context, player: Player) {
      if (current !== player) return
      current = null
      listener?.let(player::removeListener)
      listener = null
      if (detached) player.release()
      detached = false
      context.stopService(Intent(context, BackgroundAudioService::class.java))
    }

    fun stopPrevious(context: Context) {
      current?.let { stop(context, it) }
    }
  }
}
