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

private final class SessionBox: @unchecked Sendable {
  let session: AVAssetExportSession
  init(_ session: AVAssetExportSession) { self.session = session }
}

public class ClipStudioModule: Module {
  // No colour management: the matrix runs on the encoded values, the way the
  // TypeScript filters are defined and the way Android applies them. With
  // Core Image's default linear working space every filter came out lighter
  // on iOS than on Android.
  private static let ciContext = CIContext(options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull()])

  public func definition() -> ModuleDefinition {
    Name("ClipStudio")

    AsyncFunction("getInfo") { (uri: String) async throws -> [String: Any?] in
      let url = try Self.fileURL(uri)
      let asset = AVURLAsset(url: url)
      guard let track = try await asset.loadTracks(withMediaType: .video).first else {
        throw ClipStudioError.noVideoTrack
      }
      let (naturalSize, transform) = try await track.load(.naturalSize, .preferredTransform)
      let size = naturalSize.applying(transform)
      let duration = try await asset.load(.duration)
      let bytes = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)?.doubleValue
      return [
        "durationMs": CMTimeGetSeconds(duration) * 1000,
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

    AsyncFunction("exportClip") { (uri: String, options: ExportOptions) async throws -> String in
      try await self.export(uri: uri, options: options)
    }
  }

  // MARK: - Export

  private func export(uri: String, options: ExportOptions) async throws -> String {
    let url = try Self.fileURL(uri)
    let asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
    guard !(try await asset.loadTracks(withMediaType: .video)).isEmpty else { throw ClipStudioError.noVideoTrack }

    let durationMs = CMTimeGetSeconds(try await asset.load(.duration)) * 1000
    let start = max(0, options.startMs)
    let end = min(options.endMs, durationMs)
    guard end > start else { throw ClipStudioError.invalidRange }

    let matrix = options.colorMatrix.flatMap { $0.count == 9 ? $0 : nil }
    let reencode = matrix != nil || options.precise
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

    if let m = matrix {
      // applyingCIFiltersWithHandler keeps the track's preferredTransform, so portrait
      // clips stay portrait.
      session.videoComposition = AVMutableVideoComposition(asset: asset) { request in
        let source = request.sourceImage
        let output = Self.applyMatrix(m, to: source.clampedToExtent()).cropped(to: source.extent)
        request.finish(with: output, context: Self.ciContext)
      }
    }

    // The session is only read again inside its own completion handler.
    let box = SessionBox(session)
    return try await withCheckedThrowingContinuation { continuation in
      box.session.exportAsynchronously {
        let session = box.session
        switch session.status {
        case .completed:
          continuation.resume(returning: out.absoluteString)
        case .cancelled:
          continuation.resume(throwing: ClipStudioError.exportFailed("cancelled"))
        default:
          continuation.resume(throwing: ClipStudioError.exportFailed(
            session.error?.localizedDescription ?? "unknown error"))
        }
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

  /// A 3x3 row-major matrix as CIColorMatrix's R/G/B vectors.
  private static func applyMatrix(_ m: [Double], to image: CIImage) -> CIImage {
    let v = m.map { CGFloat($0) }
    return image
      .applyingFilter("CIColorMatrix", parameters: [
        "inputRVector": CIVector(x: v[0], y: v[1], z: v[2], w: 0),
        "inputGVector": CIVector(x: v[3], y: v[4], z: v[5], w: 0),
        "inputBVector": CIVector(x: v[6], y: v[7], z: v[8], w: 0),
        "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 1),
        "inputBiasVector": CIVector(x: 0, y: 0, z: 0, w: 0),
      ])
  }

  private func writeJPEG(_ cg: CGImage, matrix: [Double]?, quality: Double) throws -> String {
    var image = cg
    if let m = matrix, m.count == 9 {
      let input = CIImage(cgImage: cg)
      let output = Self.applyMatrix(m, to: input)
      if let rendered = Self.ciContext.createCGImage(output, from: input.extent) {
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
