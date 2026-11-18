import ImageIO
import UIKit
import UniformTypeIdentifiers

/// The nomnom row in the share sheet. It takes one photo, files a copy of at
/// most 2048 px in the app group's inbox, and opens nomnom, which starts the
/// meal screen with it (ShareInbox in the app). The app also checks the inbox
/// when it comes forward, so the photo still lands if iOS won't let a share
/// extension open its app.
final class ShareViewController: UIViewController
{
    /// The same group and folder as ShareInbox in the app.
    private static let group = "group.com.clupai.nomnom"
    /// Plenty for the meal screen's preview; the server only ever sees 768 px.
    private static let maxPixel = 2048
    /// Decode straight to the small copy instead of keeping the full photo:
    /// an extension is killed past about 120 MB.
    private static let noCache = [kCGImageSourceShouldCache: false] as CFDictionary
    private var started = false
    /// Set once the request is closed or cancelled, so nothing closes it twice.
    private var ended = false
    /// The copy in the inbox, so Cancel can take it back out.
    private var filed: URL?
    private let card = UIView()

    override func viewDidLoad()
    {
        super.viewDidLoad()
        view.backgroundColor = .clear
        view.tintColor = Self.dynamic(light: 0x3B7529, dark: 0x86C26B)
        buildCard()
    }

    override func viewDidAppear(_ animated: Bool)
    {
        super.viewDidAppear(animated)
        if started {
            return
        }
        started = true
        // Most photos are filed in a blink. The card only shows when one is
        // slow, like a photo still coming down from iCloud.
        UIView.animate(withDuration: 0.2, delay: 0.4, options: [.allowUserInteraction]) {
            self.card.alpha = 1
            self.view.backgroundColor = Self.scrim
        }
        guard let provider = firstImage() else {
            fail()
            return
        }
        Self.file(provider) { [weak self] filed in
            DispatchQueue.main.async {
                guard let self, !self.ended else {
                    // Cancelled while it was being filed: don't leave it for the app.
                    if let filed {
                        try? FileManager.default.removeItem(at: filed)
                    }
                    return
                }
                if filed != nil {
                    self.filed = filed
                    self.openApp()
                } else {
                    self.fail()
                }
            }
        }
    }

    private func firstImage() -> NSItemProvider?
    {
        let items = extensionContext?.inputItems.compactMap { $0 as? NSExtensionItem } ?? []
        return items.flatMap { $0.attachments ?? [] }
            .first { $0.hasItemConformingToTypeIdentifier(UTType.image.identifier) }
    }

    /// Read the photo as a file if the source offers one (no full decode), as
    /// data if not, and as an image object last, for apps that share a
    /// UIImage. `done` gets the filed copy, on a background queue.
    private static func file(_ provider: NSItemProvider, done: @escaping @Sendable (URL?) -> Void)
    {
        let type = UTType.image.identifier
        provider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
            // The file is gone once this returns, so copy it now.
            if let url, let source = readable(CGImageSourceCreateWithURL(url as CFURL, noCache)) {
                done(write(source))
                return
            }
            provider.loadDataRepresentation(forTypeIdentifier: type) { data, _ in
                if let data, let source = readable(CGImageSourceCreateWithData(data as CFData, noCache)) {
                    done(write(source))
                    return
                }
                guard provider.canLoadObject(ofClass: UIImage.self) else {
                    done(nil)
                    return
                }
                _ = provider.loadObject(ofClass: UIImage.self) { object, _ in
                    guard let data = (object as? UIImage)?.jpegData(compressionQuality: 0.9),
                          let source = readable(CGImageSourceCreateWithData(data as CFData, noCache)) else {
                        done(nil)
                        return
                    }
                    done(write(source))
                }
            }
        }
    }

    /// The source if it holds an image. Bytes that aren't one, like an
    /// archived UIImage, still make a source, just an empty one.
    private static func readable(_ source: CGImageSource?) -> CGImageSource?
    {
        guard let source, CGImageSourceGetCount(source) > 0 else {
            return nil
        }
        return source
    }

    /// Write the photo upright as JPEG. It goes in under a hidden name and is
    /// renamed when whole, so the app never reads half a file. Older shares go
    /// only after that, so a photo that won't decode never costs the one waiting.
    private static func write(_ source: CGImageSource) -> URL?
    {
        let fm = FileManager.default
        guard let inbox = fm.containerURL(forSecurityApplicationGroupIdentifier: group)?
            .appending(path: "inbox", directoryHint: .isDirectory) else {
            return nil
        }
        try? fm.createDirectory(at: inbox, withIntermediateDirectories: true)
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixel,
            kCGImageSourceShouldCacheImmediately: false,
        ]
        let name = "shared-\(UUID().uuidString).jpg"
        let partial = inbox.appending(path: ".\(name)")
        let filed = inbox.appending(path: name)
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let destination = CGImageDestinationCreateWithURL(partial as CFURL, UTType.jpeg.identifier as CFString, 1, nil)
        else {
            return nil
        }
        CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: 0.9] as CFDictionary)
        guard CGImageDestinationFinalize(destination) else {
            try? fm.removeItem(at: partial)
            return nil
        }
        // Listed before this one is published, so two shares at once can't
        // delete each other. Hidden files are writes still under way; the app
        // clears stale ones.
        let older = (try? fm.contentsOfDirectory(at: inbox, includingPropertiesForKeys: nil, options: .skipsHiddenFiles)) ?? []
        do {
            try fm.moveItem(at: partial, to: filed)
        } catch {
            try? fm.removeItem(at: partial)
            return nil
        }
        for old in older {
            try? fm.removeItem(at: old)
        }
        return filed
    }

    /// Share extensions get no open-URL call of their own; the app object up
    /// the responder chain has one. Extension builds may not name it, so it
    /// is looked up at run time. Closes once iOS answers; if iOS won't open
    /// nomnom from here, it says where the photo went instead.
    private func openApp()
    {
        typealias Open = @convention(c) (NSObject, Selector, NSURL, NSDictionary, (@convention(block) (Bool) -> Void)?) -> Void
        let selector = NSSelectorFromString("openURL:options:completionHandler:")
        var responder: UIResponder? = self
        while let next = responder {
            if next is UIApplication, next.responds(to: selector), let url = NSURL(string: "nomnom://share") {
                let open = unsafeBitCast(next.method(for: selector), to: Open.self)
                let answered: @convention(block) (Bool) -> Void = { [weak self] opened in
                    DispatchQueue.main.async {
                        if opened {
                            self?.finish()
                        } else {
                            self?.saved()
                        }
                    }
                }
                open(next, selector, url, NSDictionary(), answered)
                // In case the answer never comes.
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
                    self?.finish()
                }
                return
            }
            responder = next.next
        }
        saved()
    }

    private func finish()
    {
        if ended {
            return
        }
        ended = true
        extensionContext?.completeRequest(returningItems: nil)
    }

    private func cancel()
    {
        if ended {
            return
        }
        ended = true
        // Still waiting on iOS to open nomnom: the photo mustn't turn up later.
        if let filed {
            try? FileManager.default.removeItem(at: filed)
        }
        extensionContext?.cancelRequest(withError: CocoaError(.userCancelled))
    }

    /// iOS wouldn't open nomnom from here. The photo waits in the inbox, and
    /// ShareInbox takes it when nomnom next comes forward.
    private func saved()
    {
        if ended {
            return
        }
        ended = true
        card.isHidden = true
        let alert = UIAlertController(title: "Saved for nomnom",
                                      message: "Open nomnom in the next 15 minutes to log it.",
                                      preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak self] _ in
            self?.extensionContext?.completeRequest(returningItems: nil)
        })
        present(alert, animated: true)
    }

    private func fail()
    {
        if ended {
            return
        }
        ended = true
        card.isHidden = true
        let alert = UIAlertController(title: "Couldn't read that photo", message: nil, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak self] _ in
            self?.extensionContext?.cancelRequest(withError: CocoaError(.fileReadCorruptFile))
        })
        present(alert, animated: true)
    }

    /// A small card with a spinner and Cancel, in the app's colours. Nunito
    /// lives in the app, so the card uses the rounded system face.
    private func buildCard()
    {
        let spinner = UIActivityIndicatorView(style: .medium)
        spinner.color = Self.dynamic(light: 0x6F675F, dark: 0x9B928A)
        spinner.startAnimating()
        let label = UILabel()
        label.text = "Opening nomnom"
        label.font = Self.rounded(.headline)
        label.textColor = Self.dynamic(light: 0x1F1B17, dark: 0xF6F1EB)
        label.adjustsFontForContentSizeCategory = true
        let cancel = UIButton(type: .system)
        cancel.setTitle("Cancel", for: .normal)
        cancel.titleLabel?.font = Self.rounded(.body)
        cancel.titleLabel?.adjustsFontForContentSizeCategory = true
        cancel.addAction(UIAction { [weak self] _ in
            self?.cancel()
        }, for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [spinner, label, cancel])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 12
        stack.setCustomSpacing(16, after: label)
        stack.translatesAutoresizingMaskIntoConstraints = false
        card.backgroundColor = Self.dynamic(light: 0xFFFFFF, dark: 0x201C19)
        card.layer.cornerRadius = 24
        card.layer.cornerCurve = .continuous
        card.alpha = 0
        card.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(stack)
        view.addSubview(card)
        NSLayoutConstraint.activate([
            card.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            card.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            card.widthAnchor.constraint(greaterThanOrEqualToConstant: 220),
            card.widthAnchor.constraint(lessThanOrEqualTo: view.widthAnchor, constant: -48),
            stack.topAnchor.constraint(equalTo: card.topAnchor, constant: 24),
            stack.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -14),
            stack.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 28),
            stack.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -28),
        ])
    }

    /// The app's scrim: warm ink in light mode, black in dark.
    private static let scrim = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(white: 0, alpha: 0.6)
            : UIColor(red: 0x1F / 255, green: 0x1B / 255, blue: 0x17 / 255, alpha: 0.45)
    }

    private static func dynamic(light: UInt32, dark: UInt32) -> UIColor
    {
        UIColor { traits in
            let hex = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255,
                           green: CGFloat((hex >> 8) & 0xFF) / 255,
                           blue: CGFloat(hex & 0xFF) / 255,
                           alpha: 1)
        }
    }

    /// The rounded face at the text style's default size, scaled with the
    /// reader's text size setting.
    private static func rounded(_ style: UIFont.TextStyle) -> UIFont
    {
        let base = UIFont.preferredFont(forTextStyle: style,
                                        compatibleWith: UITraitCollection(preferredContentSizeCategory: .large))
        let face = base.fontDescriptor.withDesign(.rounded).map { UIFont(descriptor: $0, size: base.pointSize) } ?? base
        return UIFontMetrics(forTextStyle: style).scaledFont(for: face)
    }
}
