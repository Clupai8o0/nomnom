import SwiftUI

// Warm and plain. A warm paper ground, near-black ink, one leaf-green accent
// for the thing you tap, and soft gold for the game. Food photos bring their
// own colour, so the app stays quiet around them.
//
// Shape language matters more than hue: soft, rounded, sans-only, no borders,
// space instead of dividers, faint warm shadows. Colour has one job each:
// accent is only for what you tap, gold only for the game, ink carries information.
// Same values as mobile/src/lib/theme.ts.

extension Color
{
    init(hex: UInt32, alpha: Double = 1)
    {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xFF) / 255,
                  green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255,
                  opacity: alpha)
    }
}

struct Palette
{
    let ground: Color
    let surface: Color
    let sunk: Color
    let ink: Color
    let inkMuted: Color
    let accent: Color
    let accentSoft: Color
    let onAccent: Color
    let danger: Color
    let gold: Color
    let goldSoft: Color
    let shadow: Color
    let scrim: Color
    /// Ink on gold, the same in both themes (gold stays light).
    let onGold: Color = Color(hex: 0x1F1B17)

    static let light = Palette(
        ground: Color(hex: 0xFAF7F3),
        surface: Color(hex: 0xFFFFFF),
        sunk: Color(hex: 0xF0EBE4),
        ink: Color(hex: 0x1F1B17),
        inkMuted: Color(hex: 0x6F675F),
        accent: Color(hex: 0x3B7529),
        accentSoft: Color(hex: 0xE4EEDA),
        onAccent: Color(hex: 0xFFFFFF),
        danger: Color(hex: 0xC7313A),
        gold: Color(hex: 0xF2C63D),
        goldSoft: Color(hex: 0xFBF1DC),
        shadow: Color(hex: 0x3D3A1F),
        scrim: Color(hex: 0x1F1B17, alpha: 0.45)
    )

    // Dark soft tones are plain raised greys, never a faded tint: a see-through
    // yellow or orange on near-black reads as mud (owner, 14 Nov 2026).
    static let dark = Palette(
        ground: Color(hex: 0x151311),
        surface: Color(hex: 0x201C19),
        sunk: Color(hex: 0x0E0C0A),
        ink: Color(hex: 0xF6F1EB),
        inkMuted: Color(hex: 0x9B928A),
        accent: Color(hex: 0x86C26B),
        accentSoft: Color(hex: 0x38312C),
        onAccent: Color(hex: 0x0E1A09),
        danger: Color(hex: 0xFF8C86),
        gold: Color(hex: 0xF6C766),
        goldSoft: Color(hex: 0x332D28),
        shadow: Color(hex: 0x000000),
        scrim: Color(hex: 0x000000, alpha: 0.6)
    )
}

private struct PaletteKey: EnvironmentKey
{
    static let defaultValue = Palette.light
}

extension EnvironmentValues
{
    var palette: Palette {
        get { self[PaletteKey.self] }
        set { self[PaletteKey.self] = newValue }
    }
}

/// Light or dark, picked in Settings. Light until the user picks; `.system` follows the phone.
enum ThemeChoice: String, CaseIterable
{
    case system, light, dark

    private static let key = "nomnom_theme"

    static var saved: ThemeChoice {
        get { ThemeChoice(rawValue: UserDefaults.standard.string(forKey: key) ?? "") ?? .light }
        set { UserDefaults.standard.set(newValue.rawValue, forKey: key) }
    }

    var scheme: ColorScheme? {
        switch self {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }
}

/// Injects the palette that matches the effective colour scheme.
struct Themed<Content: View>: View
{
    @Environment(\.colorScheme) private var scheme
    @ViewBuilder var content: Content

    var body: some View {
        content.environment(\.palette, scheme == .dark ? .dark : .light)
    }
}

enum Radius
{
    /// No capsules anywhere (owner, 14 Nov 2026): buttons and chips use `chip`,
    /// small tags use `tag`. Round things are drawn as circles on purpose.
    static let chip: CGFloat = 16
    static let tag: CGFloat = 9
    static let row: CGFloat = 16
    static let card: CGFloat = 24
    static let sheet: CGFloat = 32
}

/// 4-pt scale.
func space(_ n: CGFloat) -> CGFloat
{
    n * 4
}

// MARK: type

enum TypeStyle
{
    case display, title, body, label, small

    var font: Font {
        switch self {
        case .display: .custom("Fredoka-SemiBold", size: 56, relativeTo: .largeTitle)
        case .title: .custom("Fredoka-SemiBold", size: 26, relativeTo: .title)
        case .body: .custom("NunitoSans-Regular", size: 17, relativeTo: .body)
        case .label: .custom("NunitoSans-SemiBold", size: 15, relativeTo: .subheadline)
        case .small: .custom("NunitoSans-SemiBold", size: 13, relativeTo: .footnote)
        }
    }

    var tracking: CGFloat {
        switch self {
        case .display: -1.4
        case .title: -0.4
        default: 0
        }
    }

    /// Big type grows with the system text size, but only so far: a 56 pt
    /// number doubled would push the screen sideways.
    var maxSize: DynamicTypeSize {
        switch self {
        case .display: .xxLarge
        case .title: .xxxLarge
        default: .accessibility1
        }
    }
}

extension Font
{
    static func nunito(_ size: CGFloat, weight: Font.Weight = .regular) -> Font
    {
        let name = switch weight {
        case .bold, .heavy, .black: "NunitoSans-Bold"
        case .semibold, .medium: "NunitoSans-SemiBold"
        default: "NunitoSans-Regular"
        }
        return .custom(name, size: size)
    }

    static func fredoka(_ size: CGFloat, medium: Bool = false) -> Font
    {
        .custom(medium ? "Fredoka-Medium" : "Fredoka-SemiBold", size: size)
    }
}

extension View
{
    /// One of the five type styles. Pair with `.foregroundStyle(p.ink)` etc.
    func type(_ style: TypeStyle, numeric: Bool = false) -> some View
    {
        self.font(numeric ? style.font.monospacedDigit() : style.font)
            .tracking(style.tracking)
            .dynamicTypeSize(...style.maxSize)
    }

    /// A soft, tinted, barely-there lift. If you notice the shadow first, it's wrong.
    /// Level 0 is flat. Flattened first, so the shadow follows the outline, not the text inside.
    func lift(_ p: Palette, _ level: Int = 1) -> some View
    {
        compositingGroup()
            .shadow(color: level == 0 ? .clear : p.shadow.opacity(level == 1 ? 0.07 : 0.12),
                    radius: level == 1 ? 16 : 24,
                    x: 0, y: level == 0 ? 0 : level == 1 ? 6 : 10)
    }
}
