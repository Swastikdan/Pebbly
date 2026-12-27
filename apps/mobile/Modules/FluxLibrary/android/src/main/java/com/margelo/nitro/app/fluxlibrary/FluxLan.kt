package com.margelo.nitro.app.fluxlibrary

import android.util.AtomicFile
import java.io.File
import android.content.Context
import com.margelo.nitro.core.ArrayBuffer
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import com.margelo.nitro.renderer.AndroidHost
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import java.net.URL
import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLEngine
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509ExtendedTrustManager
import javax.net.ssl.X509TrustManager
import org.json.JSONArray
import org.json.JSONObject

internal object FluxLan {
  private lateinit var context: Context
  private val pins get() = context.getSharedPreferences("flux-server-certificates", Context.MODE_PRIVATE)
  private val systemTrust by lazy {
    val factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
    factory.init(null as KeyStore?)
    factory.trustManagers.filterIsInstance<X509TrustManager>().first()
  }

  fun install(appContext: Context) {
    context = appContext.applicationContext
    HttpsURLConnection.setDefaultSSLSocketFactory(SSLContext.getInstance("TLS").apply {
      init(null, arrayOf(PlaybackTrust(systemTrust)), null)
    }.socketFactory)
  }

  private fun origin(host: String, port: Int): String = "${host.lowercase().trim('[', ']')}:${if (port > 0) port else 443}"

  private fun fingerprint(certificate: X509Certificate): String =
    MessageDigest.getInstance("SHA-256").digest(certificate.encoded).joinToString(":") { "%02X".format(it) }

  fun certificate(address: String): String {
    val uri = URI(address)
    val host = requireNotNull(uri.host).trim('[', ']')
    require(uri.scheme == "https" && uri.userInfo == null)
    var presented: X509Certificate? = null
    // Capture only the certificate. This socket sends no HTTP request or credentials.
    val capture = object : X509TrustManager {
      override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
      override fun checkClientTrusted(chain: Array<X509Certificate>, auth: String) = Unit
      override fun checkServerTrusted(chain: Array<X509Certificate>, auth: String) {
        presented = chain.firstOrNull()
        throw CertificateException("Inspection only")
      }
    }
    val tls = SSLContext.getInstance("TLS").apply { init(null, arrayOf(capture), null) }
    val port = if (uri.port > 0) uri.port else 443
    Socket().use { plain ->
      plain.connect(InetSocketAddress(host, port), 5000)
      plain.soTimeout = 5000
      (tls.socketFactory.createSocket(plain, host, port, false) as SSLSocket).use { socket ->
        runCatching { socket.startHandshake() }
      }
    }
    val cert = presented ?: error("The server did not present a certificate.")
    val value = fingerprint(cert)
    val saved = pins.getString(origin(host, port), null)
    return JSONObject().put("fingerprint", value).put("trusted", saved == value)
      .put("changed", saved != null && saved != value).toString()
  }

  fun trust(address: String, value: String): String {
    val uri = URI(address)
    require(uri.scheme == "https" && uri.userInfo == null && value.matches(Regex("(?:[A-F0-9]{2}:){31}[A-F0-9]{2}")))
    check(pins.edit().putString(origin(requireNotNull(uri.host), uri.port), value).commit()) { "Could not save the certificate." }
    return value
  }

  private fun validatePin(leaf: X509Certificate?, host: String?, port: Int): Boolean {
    if (leaf == null || host == null) return false
    val pin = pins.getString(origin(host, port), null) ?: return false
    leaf.checkValidity()
    if (fingerprint(leaf) != pin) throw CertificateException("The Flux Server certificate changed.")
    return true
  }

  // Media3 uses HttpsURLConnection. Ports and hosts without an explicit pin use Android's trust rules.
  private class PlaybackTrust(private val delegate: X509TrustManager) : X509ExtendedTrustManager() {
    override fun getAcceptedIssuers() = delegate.acceptedIssuers
    override fun checkClientTrusted(chain: Array<X509Certificate>, auth: String) = delegate.checkClientTrusted(chain, auth)
    override fun checkClientTrusted(chain: Array<X509Certificate>, auth: String, socket: Socket) = checkClientTrusted(chain, auth)
    override fun checkClientTrusted(chain: Array<X509Certificate>, auth: String, engine: SSLEngine) = checkClientTrusted(chain, auth)
    override fun checkServerTrusted(chain: Array<X509Certificate>, auth: String) = delegate.checkServerTrusted(chain, auth)
    override fun checkServerTrusted(chain: Array<X509Certificate>, auth: String, socket: Socket) {
      val session = (socket as? SSLSocket)?.handshakeSession
      if (!validatePin(chain.firstOrNull(), session?.peerHost, session?.peerPort ?: -1)) {
        val extended = delegate as? X509ExtendedTrustManager
        if (extended != null) extended.checkServerTrusted(chain, auth, socket) else checkServerTrusted(chain, auth)
      }
    }
    override fun checkServerTrusted(chain: Array<X509Certificate>, auth: String, engine: SSLEngine) {
      if (!validatePin(chain.firstOrNull(), engine.peerHost, engine.peerPort)) {
        val extended = delegate as? X509ExtendedTrustManager
        if (extended != null) extended.checkServerTrusted(chain, auth, engine) else checkServerTrusted(chain, auth)
      }
    }
  }

  internal fun open(address: String): java.net.HttpURLConnection {
    val url = URL(address)
    require(url.userInfo == null && (url.protocol == "https" ||
      (url.protocol == "http" && url.host in listOf("localhost", "127.0.0.1", "10.0.2.2"))))
    val connection = url.openConnection() as java.net.HttpURLConnection
    // Use an explicit per-origin TLS context because the JS fetch transport uses Cronet.
    if (connection is HttpsURLConnection && pins.getString(origin(url.host, url.port), null) != null) {
      val pinned = object : X509TrustManager {
        override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
        override fun checkClientTrusted(chain: Array<X509Certificate>, auth: String) = throw CertificateException("Unexpected client certificate")
        override fun checkServerTrusted(chain: Array<X509Certificate>, auth: String) {
          if (!validatePin(chain.firstOrNull(), url.host, url.port)) throw CertificateException("Certificate not trusted")
        }
      }
      connection.sslSocketFactory = SSLContext.getInstance("TLS").apply { init(null, arrayOf(pinned), null) }.socketFactory
    }
    connection.instanceFollowRedirects = false
    connection.connectTimeout = 8000
    connection.readTimeout = 12000
    return connection
  }

  private val artworkCacheLock = Any()
  private const val maxArtworkCacheBytes = 192L * 1024 * 1024

  fun artwork(address: String, token: String): ArrayBuffer {
    val directory = File(AndroidHost.context.cacheDir, "artwork")
    val hash = MessageDigest.getInstance("SHA-256")
      .digest("$address\n$token".toByteArray(Charsets.UTF_8))
      .joinToString("") { "%02x".format(it) }
    val file = File(directory, hash)
    val cache = AtomicFile(file)
    val saved = synchronized(artworkCacheLock) {
      runCatching { cache.readFully() }.getOrNull()?.also { file.setLastModified(System.currentTimeMillis()) }
    }
    if (saved != null) return ArrayBuffer.copy(saved)
    val connection = open(address)
    connection.setRequestProperty("Accept", "image/*")
    if (token.isNotBlank()) connection.setRequestProperty("Authorization", "Bearer $token")
    try {
      check(connection.responseCode in 200..299) { "Server artwork request failed." }
      val output = java.io.ByteArrayOutputStream()
      connection.inputStream.use { input ->
        val buffer = ByteArray(16 * 1024)
        while (true) {
          val count = input.read(buffer)
          if (count == -1) break
          check(output.size() + count <= 12 * 1024 * 1024) { "Server artwork is too large." }
          output.write(buffer, 0, count)
        }
      }
      val bytes = output.toByteArray()
      if (bytes.isNotEmpty() && connection.contentType.orEmpty().startsWith("image/")) {
        synchronized(artworkCacheLock) {
          runCatching {
            directory.mkdirs()
            val stream = cache.startWrite()
            try {
              stream.write(bytes)
              cache.finishWrite(stream)
            } catch (error: java.io.IOException) {
              cache.failWrite(stream)
              throw error
            }

            val files = directory.listFiles().orEmpty().filter { it.isFile }.sortedBy { it.lastModified() }
            var total = files.sumOf { it.length() }
            for (entry in files) {
              if (total <= maxArtworkCacheBytes) break
              val size = entry.length()
              if (entry.delete()) total -= size
            }
          }
        }
      }
      return ArrayBuffer.copy(bytes)
    } finally {
      connection.disconnect()
    }
  }

  fun request(address: String, options: String): String {
    val connection = open(address)
    val request = JSONObject(options)
    connection.requestMethod = request.optString("method", "GET")
    val headers = request.optJSONObject("headers")
    headers?.keys()?.forEach { key -> connection.setRequestProperty(key, headers.getString(key)) }
    try {
      if (request.has("body")) {
        connection.doOutput = true
        connection.outputStream.use { it.write(request.getString("body").toByteArray(Charsets.UTF_8)) }
      }
      val status = connection.responseCode
      val input = if (status < 400) connection.inputStream else connection.errorStream
      val body = input?.bufferedReader()?.use { it.readText() }.orEmpty()
      return JSONObject().put("status", status).put("body", body).toString()
    } finally {
      connection.disconnect()
    }
  }

  @Suppress("DEPRECATION")
  fun discover(): String {
    val nsd = AndroidHost.context.getSystemService(Context.NSD_SERVICE) as NsdManager
    val found = linkedMapOf<String, JSONObject>()
    val pending = ArrayDeque<NsdServiceInfo>()
    val callbacks = mutableMapOf<String, NsdManager.ServiceInfoCallback>()
    val done = CountDownLatch(1)
    var running = true
    var resolving = false

    fun accept(info: NsdServiceInfo) {
      if (!running || info.attributes["tls"]?.decodeToString() == "0" || info.port <= 0) return
      val host = if (Build.VERSION.SDK_INT >= 34) {
        info.hostAddresses.firstOrNull { it is Inet4Address } ?: info.hostAddresses.firstOrNull()
      } else info.host
      val ip = host?.hostAddress ?: return
      val literal = if (host is Inet4Address) ip else "[${ip.substringBefore('%')}]"
      found[info.serviceName] = JSONObject().put("name", info.serviceName.removePrefix("Flux on "))
        .put("address", "https://$literal:${info.port}")
        .put("serverId", info.attributes["id"]?.decodeToString() ?: JSONObject.NULL)
    }

    fun resolveNext() {
      if (!running || resolving) return
      val service = pending.removeFirstOrNull() ?: return
      resolving = true
      nsd.resolveService(service, object : NsdManager.ResolveListener {
        override fun onResolveFailed(info: NsdServiceInfo, error: Int) {
          synchronized(found) { resolving = false; resolveNext() }
        }
        override fun onServiceResolved(info: NsdServiceInfo) {
          synchronized(found) { accept(info); resolving = false; resolveNext() }
        }
      })
    }

    val listener = object : NsdManager.DiscoveryListener {
      override fun onDiscoveryStarted(type: String) = Unit
      override fun onDiscoveryStopped(type: String) = Unit
      override fun onStartDiscoveryFailed(type: String, error: Int) { done.countDown() }
      override fun onStopDiscoveryFailed(type: String, error: Int) = Unit
      override fun onServiceLost(info: NsdServiceInfo) { synchronized(found) { found.remove(info.serviceName) } }
      override fun onServiceFound(info: NsdServiceInfo) {
        synchronized(found) {
          if (!running) return
          if (Build.VERSION.SDK_INT < 34) {
            pending += info
            resolveNext()
          } else {
            if (callbacks.containsKey(info.serviceName)) return
            val callback = object : NsdManager.ServiceInfoCallback {
              override fun onServiceInfoCallbackRegistrationFailed(error: Int) = Unit
              override fun onServiceUpdated(updated: NsdServiceInfo) { synchronized(found) { accept(updated) } }
              override fun onServiceLost() { synchronized(found) { found.remove(info.serviceName) } }
              override fun onServiceInfoCallbackUnregistered() = Unit
            }
            runCatching { nsd.registerServiceInfoCallback(info, { it.run() }, callback) }
              .onSuccess { callbacks[info.serviceName] = callback }
          }
        }
      }
    }

    nsd.discoverServices("_flux._tcp", NsdManager.PROTOCOL_DNS_SD, listener)
    try {
      done.await(5, TimeUnit.SECONDS)
    } finally {
      synchronized(found) { running = false }
      runCatching { nsd.stopServiceDiscovery(listener) }
      if (Build.VERSION.SDK_INT >= 34) {
        callbacks.values.forEach { runCatching { nsd.unregisterServiceInfoCallback(it) } }
      }
    }
    return synchronized(found) { JSONArray(found.values.toList()).toString() }
  }
}
