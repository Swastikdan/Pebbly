package com.margelo.nitro.app.fluxvideo

import android.content.Context
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.common.TrackGroup
import androidx.media3.common.text.Cue
import androidx.media3.common.text.CueGroup
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.Renderer
import androidx.media3.exoplayer.text.TextOutput
import androidx.media3.exoplayer.text.TextRenderer
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import androidx.media3.exoplayer.trackselection.ExoTrackSelection
import androidx.media3.ui.SubtitleView

// Both text renderers consume the same media period and playback clock. Media3 maps
// equally supported groups to the first renderer, so borrow its groups for the second.
internal class SubtitleSelector(context: Context) : DefaultTrackSelector(context) {
  data class Track(val group: TrackGroup, val index: Int)
  private data class Choice(val automatic: Boolean = true, val primary: Track? = null, val secondary: Track? = null)
  @Volatile private var choice = Choice()
  val secondary get() = choice.secondary

  fun reset() {
    choice = Choice()
    invalidate()
  }

  fun select(second: Boolean, track: Track?) {
    choice = if (second) choice.copy(secondary = track)
      else choice.copy(automatic = false, primary = track)
    invalidate()
  }

  override fun selectAllTracks(
    info: MappedTrackInfo,
    supports: Array<Array<IntArray>>,
    mixed: IntArray,
    params: Parameters,
  ): Array<ExoTrackSelection.Definition?> {
    val definitions = super.selectAllTracks(info, supports, mixed, params)
    val text = (0 until info.rendererCount).filter { info.getRendererType(it) == C.TRACK_TYPE_TEXT }
    if (text.size != 2) return definitions
    val (first, second) = text
    val groups = info.getTrackGroups(first)
    fun definition(track: Track?): ExoTrackSelection.Definition? {
      if (track == null || groups.indexOf(track.group) == C.INDEX_UNSET) return null
      return ExoTrackSelection.Definition(track.group, track.index)
    }
    val current = choice
    if (!current.automatic) definitions[first] = definition(current.primary)
    // Progressive sources cannot supply two sample streams for the same group.
    definitions[second] = definition(current.secondary)?.takeUnless { it.group == definitions[first]?.group }
    return definitions
  }
}

internal class SubtitleRenderers(context: Context) : DefaultRenderersFactory(context) {
  val secondary = SubtitleView(context)
  private var cues = emptyList<Cue>()
  private var mirrored: List<Cue>? = null

  // If the same language track is selected twice, share its decoded cues.
  fun syncMirror(player: Player, track: SubtitleSelector.Track?) {
    val copy = track != null && player.currentTracks.groups.any {
      it.mediaTrackGroup == track.group && it.isTrackSelected(track.index)
    }
    mirrored = if (copy) player.currentCues.cues else null
    render()
  }

  var topPercent = 8.0
    set(value) {
      field = value.coerceIn(0.0, 90.0)
      render()
    }

  private fun render() {
    secondary.setCues((mirrored ?: cues).map {
      it.buildUpon().setLine((topPercent / 100).toFloat(), Cue.LINE_TYPE_FRACTION)
        .setLineAnchor(Cue.ANCHOR_TYPE_START).build()
    })
  }

  override fun buildTextRenderers(
    context: Context, output: TextOutput, outputLooper: Looper,
    extensionRendererMode: Int, out: ArrayList<Renderer>,
  ) {
    super.buildTextRenderers(context, output, outputLooper, extensionRendererMode, out)
    out.add(TextRenderer({ group: CueGroup ->
      cues = group.cues
      render()
    }, outputLooper))
  }
}
