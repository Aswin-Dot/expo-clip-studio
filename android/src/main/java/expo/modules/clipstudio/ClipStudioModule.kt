package expo.modules.clipstudio

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.RgbMatrix
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class FrameOptions : Record {
  @Field var timeMs: Double = 0.0
  @Field var maxSize: Double = 1080.0
  @Field var colorMatrix: List<Double>? = null
  @Field var quality: Double = 0.85
}

class ExportOptions : Record {
  @Field var startMs: Double = 0.0
  @Field var endMs: Double = 0.0
  @Field var colorMatrix: List<Double>? = null
  @Field var precise: Boolean = false
}

class ClipStudioException(message: String, cause: Throwable? = null) :
  CodedException("ERR_CLIP_STUDIO", message, cause)

@OptIn(UnstableApi::class)
class ClipStudioModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw ClipStudioException("React context is not available")

  override fun definition() = ModuleDefinition {
    Name("ClipStudio")

    AsyncFunction("getInfo") { uri: String ->
      withRetriever(uri) { r ->
        val duration = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull()
          ?: throw ClipStudioException("The file has no video track")
        val w = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toDoubleOrNull() ?: 0.0
        val h = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toDoubleOrNull() ?: 0.0
        val rotation = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
        val sideways = rotation == 90 || rotation == 270
        mapOf(
          "durationMs" to duration,
          "width" to if (sideways) h else w,
          "height" to if (sideways) w else h,
          "fileSize" to fileSize(uri),
        )
      }
    }

    AsyncFunction("getFrame") { uri: String, options: FrameOptions ->
      withRetriever(uri) { r ->
        val frame = frameAt(r, options.timeMs, options.maxSize.roundToInt(), MediaMetadataRetriever.OPTION_CLOSEST)
          ?: throw ClipStudioException("Could not decode a frame at ${options.timeMs} ms")
        writeJpeg(applyMatrix(frame, options.colorMatrix), options.quality)
      }
    }

    AsyncFunction("getFrames") { uri: String, timesMs: List<Double>, maxSize: Double ->
      withRetriever(uri) { r ->
        timesMs.map { ms ->
          val frame = frameAt(r, ms, maxSize.roundToInt(), MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
            ?: throw ClipStudioException("Could not decode a frame at $ms ms")
          writeJpeg(frame, 0.7)
        }
      }
    }

    AsyncFunction("exportClip") { uri: String, options: ExportOptions, promise: Promise ->
      // Transformer must be created and started on a thread with a Looper.
      Handler(Looper.getMainLooper()).post {
        try {
          startExport(uri, options, promise)
        } catch (e: Throwable) {
          promise.reject(ClipStudioException(e.message ?: "Export failed", e))
        }
      }
    }
  }

  private fun startExport(uri: String, options: ExportOptions, promise: Promise) {
    val start = max(0.0, options.startMs).toLong()
    val end = options.endMs.toLong()
    if (end <= start) throw ClipStudioException("The trim range is empty")

    val item = MediaItem.Builder()
      .setUri(Uri.parse(uri))
      .setClippingConfiguration(
        MediaItem.ClippingConfiguration.Builder()
          .setStartPositionMs(start)
          .setEndPositionMs(end)
          .build()
      )
      .build()

    val matrix = options.colorMatrix?.takeIf { it.size == 9 }
    val effects = if (matrix != null) {
      val m4 = toColumnMajor4x4(matrix)
      Effects(listOf(), listOf(RgbMatrix { _, _ -> m4 }))
    } else {
      Effects.EMPTY
    }

    val edited = EditedMediaItem.Builder(item)
      .setEffects(effects)
      .build()

    val out = File(context.cacheDir, "clipstudio-${UUID.randomUUID()}.mp4")
    val transformer = Transformer.Builder(context)
      .setVideoMimeType(MimeTypes.VIDEO_H264)
      .setAudioMimeType(MimeTypes.AUDIO_AAC)
      .addListener(object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
          promise.resolve(Uri.fromFile(out).toString())
        }

        override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
          out.delete()
          promise.reject(ClipStudioException(exportException.message ?: "Export failed", exportException))
        }
      })
      .build()

    transformer.start(edited, out.absolutePath)
  }

  /** 3x3 row-major -> 4x4 column-major, the layout RgbMatrix and OpenGL expect. */
  private fun toColumnMajor4x4(m: List<Double>): FloatArray {
    val f = m.map { it.toFloat() }
    return floatArrayOf(
      f[0], f[3], f[6], 0f,
      f[1], f[4], f[7], 0f,
      f[2], f[5], f[8], 0f,
      0f, 0f, 0f, 1f,
    )
  }

  private fun retriever(uri: String): MediaMetadataRetriever {
    val r = MediaMetadataRetriever()
    try {
      val parsed = Uri.parse(uri)
      if (parsed.scheme == null || parsed.scheme == "file") {
        r.setDataSource(parsed.path ?: uri)
      } else {
        r.setDataSource(context, parsed)
      }
    } catch (e: Exception) {
      r.release()
      throw ClipStudioException("Not a readable video: $uri", e)
    }
    return r
  }

  private inline fun <T> withRetriever(uri: String, block: (MediaMetadataRetriever) -> T): T {
    val r = retriever(uri)
    try {
      return block(r)
    } finally {
      r.release()
    }
  }

  private fun frameAt(r: MediaMetadataRetriever, ms: Double, maxSize: Int, option: Int): Bitmap? {
    val us = (ms * 1000).toLong()
    val full = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      r.getScaledFrameAtTime(us, option, maxSize, maxSize)
    } else {
      r.getFrameAtTime(us, option)
    } ?: return null
    val longest = max(full.width, full.height)
    if (longest <= maxSize) return full
    val scale = maxSize.toFloat() / longest
    return Bitmap.createScaledBitmap(full, (full.width * scale).roundToInt(), (full.height * scale).roundToInt(), true)
  }

  /** android.graphics.ColorMatrix is 4x5 row-major, so the 3x3 slots straight in. */
  private fun applyMatrix(src: Bitmap, m: List<Double>?): Bitmap {
    if (m == null || m.size != 9) return src
    val f = m.map { it.toFloat() }
    val cm = ColorMatrix(
      floatArrayOf(
        f[0], f[1], f[2], 0f, 0f,
        f[3], f[4], f[5], 0f, 0f,
        f[6], f[7], f[8], 0f, 0f,
        0f, 0f, 0f, 1f, 0f,
      )
    )
    val out = Bitmap.createBitmap(src.width, src.height, Bitmap.Config.ARGB_8888)
    Canvas(out).drawBitmap(src, 0f, 0f, Paint().apply { colorFilter = ColorMatrixColorFilter(cm) })
    return out
  }

  private fun writeJpeg(bitmap: Bitmap, quality: Double): String {
    val file = File(context.cacheDir, "clipstudio-${UUID.randomUUID()}.jpg")
    FileOutputStream(file).use {
      bitmap.compress(Bitmap.CompressFormat.JPEG, (min(1.0, max(0.0, quality)) * 100).roundToInt(), it)
    }
    return Uri.fromFile(file).toString()
  }

  private fun fileSize(uri: String): Double? {
    val parsed = Uri.parse(uri)
    if (parsed.scheme == null || parsed.scheme == "file") {
      return File(parsed.path ?: uri).takeIf { it.exists() }?.length()?.toDouble()
    }
    return context.contentResolver.openAssetFileDescriptor(parsed, "r")?.use { it.length.toDouble() }
  }
}
