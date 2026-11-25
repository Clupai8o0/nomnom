import Foundation

/// Whether this device allows meal and scale photos to go to Claude (Apple 5.1.2(i)).
enum AiConsent
{
    /// `nil` = not answered yet.
    static var value: Bool?
    {
        guard let raw = Keychain.get(StoreKey.aiConsent) else {
            return nil
        }
        return raw == "1"
    }

    static var needsPrompt: Bool {
        value == nil
    }

    static func set(_ allowed: Bool)
    {
        Keychain.set(StoreKey.aiConsent, allowed ? "1" : "0")
    }

    /// Clear consent (e.g. when user turns it off from Settings, they can re-prompt).
    static func clear()
    {
        Keychain.delete(StoreKey.aiConsent)
    }
}

/// What the consent screen should do after the user answers.
enum ConsentAfter: Hashable
{
    case home
    case snap(SnapMode)
    case mealPhoto(URL)
    case mealDescribe
    case weighPhoto(URL)
    case settingsOnly
}