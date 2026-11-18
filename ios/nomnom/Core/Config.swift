import Foundation

/// Where the API lives. Set by the NOMNOM_API_URL build setting (Info.plist key
/// NomnomAPIURL). Defaults to production; for the Next server on this Mac,
/// build with NOMNOM_API_URL=http://<the Mac's IP>:3000.
enum Config
{
    static let apiBase: URL = {
        let raw = (Bundle.main.object(forInfoDictionaryKey: "NomnomAPIURL") as? String) ?? ""
        let trimmed = raw.trimmingCharacters(in: CharacterSet(charactersIn: "/ "))
        return URL(string: trimmed.isEmpty ? "https://nomnom.clupai.com" : trimmed)!
    }()

    /// The origin Better Auth trusts for the app (`trustedOrigins` in lib/auth.ts).
    static let origin = "nomnom://"
}
