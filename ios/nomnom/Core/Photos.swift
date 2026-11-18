import ImageIO
import UIKit
import UniformTypeIdentifiers

/// Photos stay on the phone. The server gets a downscaled copy to look at and
/// keeps only the numbers; the shot is filed under the meal's id so home can
/// show it beside the row.
enum Photos
{
    /// Long enough edge for Claude to read a plate or a scale; small enough to send fast.
    nonisolated private static let sendWidth: CGFloat = 768

    /// The photo exactly as taken or picked, written to a temp file for the
    /// next screen (no re-encode; meal and weigh prepare the upload copy).
    static func saveOriginal(_ data: Data) throws -> URL
    {
        var ext = "jpg"
        if let source = CGImageSourceCreateWithData(data as CFData, nil),
           let type = CGImageSourceGetType(source),
           let found = UTType(type as String)?.preferredFilenameExtension {
            ext = found
        }
        let file = FileManager.default.temporaryDirectory.appending(path: "nomnom-original-\(UUID().uuidString).\(ext)")
        try data.write(to: file)
        return file
    }

    /// Downscale the photo at `source` to 768 px wide, JPEG at 0.6, written to
    /// a temp file. Decoding a full-size shot takes a moment, so it runs off
    /// the main thread. Returns the upload body and the file (file it as the
    /// meal's thumbnail).
    static func prepare(contentsOf source: URL) async throws -> (input: PhotoInput, file: URL)
    {
        let data = try await Task.detached(priority: .userInitiated) {
            try Photos.downscale(contentsOf: source)
        }.value
        let file = FileManager.default.temporaryDirectory.appending(path: "nomnom-\(UUID().uuidString).jpg")
        try data.write(to: file)
        return (PhotoInput(imageBase64: data.base64EncodedString(), mediaType: "image/jpeg"), file)
    }

    nonisolated private static func downscale(contentsOf url: URL) throws -> Data
    {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let pixelWidth = (props[kCGImagePropertyPixelWidth] as? NSNumber)?.doubleValue,
              let pixelHeight = (props[kCGImagePropertyPixelHeight] as? NSNumber)?.doubleValue
        else {
            throw PhotoError.unreadable
        }
        // EXIF orientations 5-8 are quarter turns: the upright width is the stored height.
        let orientation = (props[kCGImagePropertyOrientation] as? NSNumber)?.intValue ?? 1
        let turned = orientation >= 5
        let width = CGFloat(turned ? pixelHeight : pixelWidth)
        let height = CGFloat(turned ? pixelWidth : pixelHeight)
        let scale = min(1, sendWidth / max(width, 1))
        let size = CGSize(width: max(1, (width * scale).rounded()), height: max(1, (height * scale).rounded()))

        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: max(size.width, size.height),
        ]
        guard let upright = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let space = CGColorSpace(name: CGColorSpace.sRGB),
              let context = CGContext(data: nil, width: Int(size.width), height: Int(size.height),
                                      bitsPerComponent: 8, bytesPerRow: 0, space: space,
                                      bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        else {
            throw PhotoError.unreadable
        }
        // The thumbnail can come out a pixel off; draw it at the exact size.
        context.interpolationQuality = .high
        context.draw(upright, in: CGRect(origin: .zero, size: size))
        guard let resized = context.makeImage() else {
            throw PhotoError.unreadable
        }
        let out = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(out as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil) else {
            throw PhotoError.unreadable
        }
        CGImageDestinationAddImage(destination, resized, [kCGImageDestinationLossyCompressionQuality: 0.6] as CFDictionary)
        guard CGImageDestinationFinalize(destination) else {
            throw PhotoError.unreadable
        }
        return out as Data
    }

    /// The photo at `source`, decoded once at about `maxPixel` on its long
    /// edge, upright. A full-size shot is ~48 MB decoded; a preview needs a
    /// fraction of that.
    static func preview(contentsOf source: URL, maxPixel: CGFloat) async -> UIImage?
    {
        await Task.detached(priority: .userInitiated) {
            Photos.thumbnail(contentsOf: source, maxPixel: maxPixel)
        }.value
    }

    nonisolated private static func thumbnail(contentsOf url: URL, maxPixel: CGFloat) -> UIImage?
    {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: max(1, maxPixel),
        ]
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
        else {
            return nil
        }
        return UIImage(cgImage: image)
    }

    /// Long edge for a full-width preview cropped to fill: the screen's width
    /// in pixels, and a third more so a portrait shot stays sharp.
    static var previewMaxPixel: CGFloat {
        let screen = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.screen }.first
        let width = (screen?.bounds.width ?? 430) * (screen?.scale ?? 3)
        return (width * 4 / 3).rounded()
    }

    nonisolated enum PhotoError: LocalizedError
    {
        case unreadable
        var errorDescription: String? { "Couldn't read that photo." }
    }

    private static var mealsDir: URL {
        let dir = URL.documentsDirectory.appending(path: "meals")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    private static func file(for mealId: String) -> URL
    {
        mealsDir.appending(path: "\(mealId).jpg")
    }

    /// A missing thumbnail is cosmetic; never fail a log over it. Copied to a
    /// side name first, then swapped in, so a failed copy keeps the old one.
    static func keepMealPhoto(mealId: String, from source: URL)
    {
        let fm = FileManager.default
        let target = file(for: mealId)
        let staging = mealsDir.appending(path: ".\(mealId)-\(UUID().uuidString).jpg")
        do {
            try fm.copyItem(at: source, to: staging)
            if fm.fileExists(atPath: target.path) {
                _ = try fm.replaceItemAt(target, withItemAt: staging)
            } else {
                try fm.moveItem(at: staging, to: target)
            }
        } catch {
            try? fm.removeItem(at: staging)
        }
    }

    static func mealPhoto(mealId: String) -> URL?
    {
        let f = file(for: mealId)
        return FileManager.default.fileExists(atPath: f.path) ? f : nil
    }

    static func dropMealPhoto(mealId: String)
    {
        try? FileManager.default.removeItem(at: file(for: mealId))
    }
}
