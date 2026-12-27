package com.margelo.nitro.app.fluxvideo

import android.content.ContentResolver
import android.net.Uri
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.Extractor
import androidx.media3.extractor.ExtractorOutput
import androidx.media3.extractor.ExtractorsFactory
import androidx.media3.extractor.IndexSeekMap
import androidx.media3.extractor.SeekMap
import androidx.media3.extractor.mkv.MatroskaExtractor
import java.nio.ByteBuffer
import java.nio.channels.FileChannel

internal class LocalExtractorsFactory(
  private val resolver: ContentResolver,
  private val defaults: DefaultExtractorsFactory = DefaultExtractorsFactory(),
) : ExtractorsFactory by defaults {
  override fun createExtractors(uri: Uri, responseHeaders: Map<String, List<String>>): Array<Extractor> {
    val extractors = defaults.createExtractors(uri, responseHeaders)
    if (uri.scheme != "content" && uri.scheme != "file") return extractors
    for ((i, extractor) in extractors.withIndex()) {
      if (extractor.underlyingImplementation !is MatroskaExtractor) continue
      extractors[i] = object : Extractor by extractor {
        override fun init(output: ExtractorOutput) {
          extractor.init(object : ExtractorOutput by output {
            override fun seekMap(map: SeekMap) {
              output.seekMap(if (map.isSeekable) map else localIndex(uri, map.durationUs) ?: map)
            }
          })
        }
      }
    }
    return extractors
  }

  // Called on the extractor thread. Use a separate descriptor so playback keeps its read position.
  private fun localIndex(uri: Uri, durationUs: Long): SeekMap? {
    if (durationUs <= 0) return null
    return try {
      resolver.openAssetFileDescriptor(uri, "r")?.use { asset ->
        if (asset.startOffset != 0L || asset.length <= 0) return null
        asset.createInputStream().use { input ->
          MatroskaIndex(input.channel, asset.length).build(durationUs)
        }
      }
    } catch (_: Exception) {
      // Pipes, truncated files and unknown-size clusters can still play sequentially.
      null
    }
  }
}

// Walk EBML element headers only. Jump over block payloads using each cluster's declared size.
internal class MatroskaIndex(private val file: FileChannel, private val length: Long) {
  private val buffer = ByteBuffer.allocate(128).apply { limit(0) }
  private var base = 0L
  private var remaining = 100_000
  private val started = System.nanoTime()

  private fun at(offset: Long): ByteBuffer {
    require(--remaining >= 0 && System.nanoTime() - started < 3_000_000_000L)
    require(offset in 0 until length)
    if (offset < base || offset + 12 > base + buffer.limit()) {
      base = offset
      buffer.clear()
      require(file.read(buffer, offset) > 0)
      buffer.flip()
    }
    buffer.position((offset - base).toInt())
    return buffer
  }

  private fun ByteBuffer.unsigned(bytes: Int, initial: Long = 0): Long {
    var value = initial
    repeat(bytes) { value = (value shl 8) or (get().toLong() and 255L) }
    return value
  }

  private data class Element(val id: Long, val data: Long, val end: Long)

  private fun element(offset: Long, limit: Long): Element {
    val bytes = at(offset)
    val idWidth = Integer.numberOfLeadingZeros(bytes.get(bytes.position()).toInt() and 255) - 23
    require(idWidth in 1..4)
    val id = bytes.unsigned(idWidth)
    val first = bytes.get().toInt() and 255
    val extra = Integer.numberOfLeadingZeros(first) - 24
    require(extra in 0..7)
    val size = bytes.unsigned(extra, (first and (127 shr extra)).toLong())
    val data = base + bytes.position()
    val unknown = size == (1L shl (7 * (extra + 1))) - 1
    require(!unknown || id == 0x18538067L)
    require(data <= limit && (unknown || size <= limit - data))
    return Element(id, data, if (unknown) limit else data + size)
  }

  private fun number(parent: Element, id: Long): Long? {
    var offset = parent.data
    while (offset < parent.end) {
      val child = element(offset, parent.end)
      if (child.id == id) {
        val size = child.end - child.data
        require(size in 1L..8L)
        return at(child.data).unsigned(size.toInt())
      }
      offset = child.end
    }
    return null
  }

  fun build(durationUs: Long): SeekMap? {
    var segment = element(0, length)
    while (segment.id != 0x18538067L) segment = element(segment.end, length)
    var offset = segment.data
    var scaleNs = 1_000_000L
    val positions = mutableListOf<Long>()
    val times = mutableListOf<Long>()
    while (offset < segment.end) {
      val child = element(offset, segment.end)
      when (child.id) {
        0x1549A966L -> {
          require(times.isEmpty())
          scaleNs = number(child, 0x2AD7B1L) ?: 1_000_000L
          require(scaleNs > 0)
        }
        0x1F43B675L -> {
          val ticks = number(child, 0xE7L) ?: return null
          require(ticks in 0..Long.MAX_VALUE / scaleNs)
          val timeUs = ticks * scaleNs / 1000
          require(timeUs < durationUs && (times.isEmpty() || timeUs > times.last()))
          positions.add(offset)
          times.add(timeUs)
        }
      }
      offset = child.end
    }
    if (times.size < 2) return null
    return IndexSeekMap(positions.toLongArray(), times.toLongArray(), durationUs)
  }
}
