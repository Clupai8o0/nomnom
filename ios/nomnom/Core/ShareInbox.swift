import Foundation

/// Photos from the share sheet. The share extension (ios/nomnomShare) files
/// one JPEG in the app group's inbox and opens `nomnom://share`. The app also
/// looks here whenever it comes forward, in case iOS blocked that open.
enum ShareInbox
{
    /// The same group as the extension; both targets carry it in their entitlements.
    private static let group = "group.com.clupai.nomnom"
    /// A share older than this was given up on; don't spring it on anyone later.
    private static let fresh: TimeInterval = 15 * 60

    /// The newest fresh shared photo, copied into the app's own temp folder,
    /// like a photo picked in the camera. Empties the inbox either way. A
    /// hidden file is a photo still being written: left alone unless it is
    /// stale (an extension that died mid-write).
    static func take() -> URL?
    {
        let fm = FileManager.default
        guard let inbox = fm.containerURL(forSecurityApplicationGroupIdentifier: group)?
                .appending(path: "inbox", directoryHint: .isDirectory),
              let all = try? fm.contentsOfDirectory(at: inbox, includingPropertiesForKeys: [.contentModificationDateKey]),
              !all.isEmpty else {
            return nil
        }
        let isFresh = { (file: URL) -> Bool in
            guard let at = try? file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate else {
                return false
            }
            return -at.timeIntervalSinceNow < fresh
        }
        let files = all.filter { !$0.lastPathComponent.hasPrefix(".") }
        let stale = all.filter { $0.lastPathComponent.hasPrefix(".") && !isFresh($0) }
        defer {
            for file in files + stale {
                try? fm.removeItem(at: file)
            }
        }
        let dated = files.compactMap { file -> (file: URL, at: Date)? in
            guard file.lastPathComponent.hasPrefix("shared-"), file.pathExtension == "jpg", isFresh(file),
                  let at = try? file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate else {
                return nil
            }
            return (file, at)
        }
        guard let newest = dated.max(by: { $0.at < $1.at })?.file else {
            return nil
        }
        let target = fm.temporaryDirectory.appending(path: "nomnom-original-\(UUID().uuidString).jpg")
        do {
            try fm.copyItem(at: newest, to: target)
            return target
        } catch {
            return nil
        }
    }
}
