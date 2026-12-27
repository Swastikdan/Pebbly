package com.example.fluxnitro

import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.os.Build
import android.os.Bundle
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import androidx.appcompat.app.AppCompatDelegate
import com.margelo.nitro.app.fluxstorage.HybridFluxStorage
import com.margelo.nitro.app.fluxlibrary.HybridFluxLibrary
import com.margelo.nitro.app.fluxvideo.PlaybackHost
import com.margelo.nitroui.runtime.NitroActivity
import java.io.File

class MainActivity : NitroActivity(), PlaybackHost {
  override var onPlaybackUserLeaveHint: (() -> Unit)? = null

  override var onVideoScale: ((Float) -> Unit)? = null
  private var pinching = false
  private val pinchDetector by lazy {
    ScaleGestureDetector(this, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
      override fun onScale(detector: ScaleGestureDetector): Boolean {
        onVideoScale?.invoke(detector.scaleFactor)
        return true
      }
    }).apply {
      isQuickScaleEnabled = false
      isStylusScaleEnabled = false
    }
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) pinching = false
    if (onVideoScale == null && !pinching) return super.dispatchTouchEvent(event)
    pinchDetector.onTouchEvent(event)
    // Cancel Nitro's single-finger tap, seek or speed boost as soon as a second finger lands.
    if (!pinching && event.actionMasked == MotionEvent.ACTION_POINTER_DOWN) {
      pinching = true
      val cancel = MotionEvent.obtain(event)
      cancel.action = MotionEvent.ACTION_CANCEL
      super.dispatchTouchEvent(cancel)
      cancel.recycle()
    }
    return pinching || super.dispatchTouchEvent(event)
  }

  override fun onUserLeaveHint() {
    super.onUserLeaveHint()
    onPlaybackUserLeaveHint?.invoke()
  }

  override fun attachBaseContext(base: Context) {
    // Flux is dark-only; never follow the system light theme.
    AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_YES)
    super.attachBaseContext(base)
    HybridFluxStorage.syncSystemTheme("dark")
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    // A dismissed player task may leave a landscape request behind.
    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
    // Local builds keep the same versionCode, so a JS bundle cached by a prior
    // install can outlive the native libraries it expects and stall the splash.
    // Copying the 1.2 MB release bundle again is cheaper than a broken launch.
    File(codeCacheDir, bundleAsset).delete()
    HybridFluxLibrary.installLan(applicationContext)
    super.onCreate(savedInstanceState)
    capturePebblyLink(intent)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      splashScreen.setOnExitAnimationListener { splash ->
        splash.iconView?.animate()?.cancel()
        splash.iconView?.rotation = 0f
        splash.remove()
      }
    }
  }

  override fun onStart() {
    HybridFluxStorage.activityVisible = true
    super.onStart()
  }

  override fun onStop() {
    HybridFluxStorage.activityVisible = false
    super.onStop()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    capturePebblyLink(intent)
  }

  /** `flux://pebbly?token=…` is left in storage for the JS hand-off poller. */
  private fun capturePebblyLink(intent: Intent?) {
    val uri = intent?.data ?: return
    if (uri.scheme != "flux" || uri.host != "pebbly") return
    HybridFluxStorage.savePendingPebblyLink(uri.toString())
  }

  @Deprecated("Deprecated in Android")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    HybridFluxLibrary.handleActivityResult(requestCode, resultCode, data)
  }
}
