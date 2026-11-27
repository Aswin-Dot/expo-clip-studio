import AVFoundation
import CoreImage
import ExpoModulesCore
import UIKit

struct FrameOptions: Record {
  @Field var timeMs: Double = 0
  @Field var maxSize: Double = 1080
  @Field var colorMatrix: [Double]? = nil
  @Field var quality: Double = 0.85
}

struct ExportOptions: Record {
  @Field var startMs: Double = 0
  @Field var endMs: Double = 0
  @Field var colorMatrix: [Double]? = nil
  @Field var precise: Bool = false
}

enum ClipStudioError: Error, CustomStringConvertible {
  case invalidUri(String)
  case noVideoTrack
  case invalidRange
  case exportFailed(String)
  case encodeFailed

  var description: String {
    switch self {
    case .invalidUri(let uri): return "Not a readable file URI: \(uri)"
    case .noVideoTrack: return "The file has no video track"
    case .invalidRange: return "The trim range is empty or outside the clip"
    case .exportFailed(let reason): return "Export failed: \(reason)"
    case .encodeFailed: return "Could not encode the frame as JPEG"
    }
  }
}

public class ClipStudioModule: Module {
  private let ciContext = CIContext(options: nil)

  public func definition() -> ModuleDefinition {
    Name("ClipStudio")

    AsyncFunction("getInfo") { (uri: String) -> [String: Any?] in
      let url = try Self.fileURL(uri)
      let asset = AVURLAsset(url: url)
      guard let track = asset.tracks(withMediaType: .video).first else { throw ClipStudioError.noVideoTrack }
      let size = track.naturalSize.applying(track.preferredTransform)
      let bytes = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)?.doubleValue
      return [
        "durationMs": CMTimeGetSeconds(asset.duration) * 1000,
        "width": abs(size.width),
        "height": abs(size.height),
        "fileSize": bytes,
      ]
    }

    AsyncFunction("getFrame") { (uri: String, options: FrameOptions) -> String in
      let url = try Self.fileURL(uri)
      let generator = Self.generator(for: AVURLAsset(url: url), maxSize: options.maxSize, exact: true)
      let time = CMTime(seconds: options.timeMs / 1000, preferredTimescale: 600)
      let cg = try generator.copyCGImage(at: time, actualTime: nil)
      return try self.writeJPEG(cg, matrix: options.colorMatrix, quality: options.quality)
    }

    AsyncFunction("getFrames") { (uri: String, timesMs: [Double], maxSize: Double) -> [String] in
      let url = try Self.fileURL(uri)
      let generator = Self.generator(for: AVURLAsset(url: url), maxSize: maxSize, exact: false)
      return try timesMs.map { ms in
        let cg = try generator.copyCGImage(at: CMTime(seconds: ms / 1000, preferredTimescale: 600), actualTime: nil)
        return try self.writeJPEG(cg, matrix: nil, quality: 0.7)
      }
    }

    AsyncFunction("exportClip") { (uri: String, options: ExportOptions, promise: Promise) in
      do {
        try self.export(uri: uri, options: options, promise: promise)
      } catch {
        promise.reject("ERR_CLIP_EXPORT", String(describing: error))
      }
    }
  }

  // MARK: - Export

  private func export(uri: String, options: ExportOptions, promise: Promise) throws {
    let url = try Self.fileURL(uri)
    let asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
    guard !asset.tracks(withMediaType: .video).isEmpty else { throw ClipStudioError.noVideoTrack }

    let durationMs = CMTimeGetSeconds(asset.duration) * 1000
    let start = max(0, options.startMs)
    let end = min(options.endMs, durationMs)
    guard end > start else { throw ClipStudioError.invalidRange }

    let filter = options.colorMatrix.flatMap(Self.colorMatrixFilter)
    let reencode = filter != nil || options.precise
    let preset = reencode ? AVAssetExportPresetHighestQuality : AVAssetExportPresetPassthrough
    guard let session = AVAssetExportSession(asset: asset, presetName: preset) else {
      throw ClipStudioError.exportFailed("no export session for preset \(preset)")
    }

    let out = FileManager.default.temporaryDirectory
      .appendingPathComponent("clipstudio-\(UUID().uuidString).mp4")
    session.outputURL = out
    session.outputFileType = .mp4
    session.shouldOptimizeForNetworkUse = true
    session.timeRange = CMTimeRange(
      start: CMTime(seconds: start / 1000, preferredTimescale: 600),
      end: CMTime(seconds: end / 1000, preferredTimescale: 600))

    if let filter = filter {
      // applyingCIFiltersWithHandler keeps the track's preferredTransform, so portrait
      // clips stay portrait.
      session.videoComposition = AVMutableVideoComposition(asset: asset) { request in
        filter.setValue(request.sourceImage.clampedToExtent(), forKey: kCIInputImageKey)
        let output = (filter.outputImage ?? request.sourceImage).cropped(to: request.sourceImage.extent)
        request.finish(with: output, context: nil)
      }
    }

    session.exportAsynchronously {
      switch session.status {
      case .completed:
        promise.resolve(out.absoluteString)
      case .cancelled:
        promise.reject("ERR_CLIP_EXPORT", "Export was cancelled")
      default:
        promise.reject("ERR_CLIP_EXPORT", session.error?.localizedDescription ?? "Unknown export error")
      }
    }
  }

  // MARK: - Helpers

  private static func fileURL(_ uri: String) throws -> URL {
    if let url = URL(string: uri), url.isFileURL { return url }
    if uri.hasPrefix("/") { return URL(fileURLWithPath: uri) }
    throw ClipStudioError.invalidUri(uri)
  }

  private static func generator(for asset: AVAsset, maxSize: Double, exact: Bool) -> AVAssetImageGenerator {
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: maxSize, height: maxSize)
    if exact {
      generator.requestedTimeToleranceBefore = .zero
      generator.requestedTimeToleranceAfter = .zero
    }
    return generator
  }

  /// A 3x3 row-major matrix becomes CIColorMatrix's R/G/B vectors.
  private static func colorMatrixFilter(_ m: [Double]) -> CIFilter? {
    guard m.count == 9, let filter = CIFilter(name: "CIColorMatrix") else { return nil }
    let v = m.map { CGFloat($0) }
    filter.setValue(CIVector(x: v[0], y: v[1], z: v[2], w: 0), forKey: "inputRVector")
    filter.setValue(CIVector(x: v[3], y: v[4], z: v[5], w: 0), forKey: "inputGVector")
    filter.setValue(CIVector(x: v[6], y: v[7], z: v[8], w: 0), forKey: "inputBVector")
    filter.setValue(CIVector(x: 0, y: 0, z: 0, w: 1), forKey: "inputAVector")
    filter.setValue(CIVector(x: 0, y: 0, z: 0, w: 0), forKey: "inputBiasVector")
    return filter
  }

  private func writeJPEG(_ cg: CGImage, matrix: [Double]?, quality: Double) throws -> String {
    var image = cg
    if let m = matrix, let filter = Self.colorMatrixFilter(m) {
      let input = CIImage(cgImage: cg)
      filter.setValue(input, forKey: kCIInputImageKey)
      if let output = filter.outputImage, let rendered = ciContext.createCGImage(output, from: input.extent) {
        image = rendered
      }
    }
    guard let data = UIImage(cgImage: image).jpegData(compressionQuality: CGFloat(quality)) else {
      throw ClipStudioError.encodeFailed
    }
    let out = FileManager.default.temporaryDirectory
      .appendingPathComponent("clipstudio-\(UUID().uuidString).jpg")
    try data.write(to: out)
    return out.absoluteString
  }
}
