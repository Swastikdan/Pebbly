package com.margelo.nitro.app.fluxstorage

import android.app.Application
import android.app.UiModeManager
import android.content.Context
import android.database.ContentObserver
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callOnUI
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject

class HybridFluxStorage : HybridFluxStorageSpec() {
  companion object : HybridFluxStorageSpec.Companion {
    private const val SYNC_SESSION_KEY = "flux.sync.session.v1"
    private val secureKeys = setOf(SYNC_SESSION_KEY, "flux.pebbly.v2", "flux.pebbly.challenge.v1", "flux.download-account.v1")
    private const val APPEARANCE_KEY = "flux.preferences.v1"
    private const val PENDING_PEBBLY_LINK_KEY = "flux.pebbly.link.v1"

    private fun theme(raw: String): String =
      runCatching { JSONObject(raw).optString("theme") }.getOrDefault("")

    var activityVisible = false
      set(value) {
        if (field == value) return
        field = value
        notifyMotionListener()
        activityListener?.callOnUI(value)
      }
    override fun isForeground(): Boolean = activityVisible

    private var activityListener: Callback<(Boolean) -> Unit>? = null

    override fun setActivityListener(listener: Callback<(Boolean) -> Unit>?) {
      activityListener = listener
      listener?.callOnUI(activityVisible)
    }

    private var motionListener: Callback<(Boolean) -> Unit>? = null
    private val motionObserver = object : ContentObserver(Handler(Looper.getMainLooper())) {
      override fun onChange(selfChange: Boolean) = notifyMotionListener()
    }

    private fun notifyMotionListener() {
      motionListener?.callOnUI(activityVisible && Settings.Global.getFloat(
        appContext.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f,
      ) > 0f)
    }

    override fun setMotionListener(listener: Callback<(Boolean) -> Unit>?) {
      val resolver = appContext.contentResolver
      if (motionListener != null) resolver.unregisterContentObserver(motionObserver)
      motionListener = listener
      if (listener != null) {
        resolver.registerContentObserver(
          Settings.Global.getUriFor(Settings.Global.ANIMATOR_DURATION_SCALE), false, motionObserver,
        )
        notifyMotionListener()
      }
    }

    fun savedTheme(): String = theme(read(APPEARANCE_KEY))

    /** Hand-off from Pebbly's /connect-flux page; JS consumes and clears it. */
    fun savePendingPebblyLink(link: String) {
      write(PENDING_PEBBLY_LINK_KEY, link)
      if (activityVisible) activityListener?.callOnUI(true)
    }

    fun syncSystemTheme(theme: String) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
      val mode = when (theme) {
        "dark" -> UiModeManager.MODE_NIGHT_YES
        "light" -> UiModeManager.MODE_NIGHT_NO
        else -> UiModeManager.MODE_NIGHT_AUTO
      }
      appContext.getSystemService(UiModeManager::class.java).setApplicationNightMode(mode)
    }

    /** Application context without an Activity dependency. */
    private val appContext: Context by lazy {
      Class.forName("android.app.ActivityThread")
        .getMethod("currentApplication")
        .invoke(null) as Application
    }

    private val preferences
      get() = appContext.getSharedPreferences("flux.preferences", Context.MODE_PRIVATE)

    @Synchronized
    private fun syncKey(): SecretKey {
      val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      (store.getKey(SYNC_SESSION_KEY, null) as? SecretKey)?.let { return it }
      return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
        init(KeyGenParameterSpec.Builder(
          SYNC_SESSION_KEY, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        ).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
          .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
          .build())
        generateKey()
      }
    }

    override fun read(key: String): String {
      val value = preferences.getString(key, "") ?: ""
      if (key !in secureKeys || value.isEmpty()) return value
      val (iv, payload) = value.split('.', limit = 2)
      val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
        init(Cipher.DECRYPT_MODE, syncKey(), GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
      }
      return cipher.doFinal(Base64.decode(payload, Base64.NO_WRAP)).toString(Charsets.UTF_8)
    }

    override fun write(key: String, value: String) {
      if (key in secureKeys) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
          init(Cipher.ENCRYPT_MODE, syncKey())
        }
        val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
        val payload = Base64.encodeToString(cipher.doFinal(value.toByteArray()), Base64.NO_WRAP)
        check(preferences.edit().putString(key, "$iv.$payload").commit()) { "Could not save the sync session." }
        return
      }
      val previousTheme = if (key == APPEARANCE_KEY) savedTheme() else null
      preferences.edit().putString(key, value).apply()
      if (previousTheme != null) {
        val nextTheme = theme(value)
        if (nextTheme != previousTheme) syncSystemTheme(nextTheme)
      }
    }

    override fun remove(key: String) {
      if (key in secureKeys) {
        check(preferences.edit().remove(key).commit()) { "Could not remove the sync session." }
      } else {
        preferences.edit().remove(key).apply()
      }
    }
  }
}
