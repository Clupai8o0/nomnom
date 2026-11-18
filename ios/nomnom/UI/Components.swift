import SwiftUI
import UIKit

// The building blocks every screen uses: text, a button, a chip, a card, the
// XP tag, an icon button and the mark. Press feedback is a quick scale plus a
// light haptic, so every tap answers even before the network does.

/// Text in one of the five styles. `muted` uses inkMuted; `color` overrides.
struct T: View
{
    @Environment(\.palette) private var p
    let text: String
    var style: TypeStyle = .body
    var muted = false
    var color: Color?
    var numeric = false

    init(_ text: String, _ style: TypeStyle = .body, muted: Bool = false, color: Color? = nil, numeric: Bool = false)
    {
        self.text = text
        self.style = style
        self.muted = muted
        self.color = color
        self.numeric = numeric
    }

    var body: some View {
        Text(text)
            .type(style, numeric: numeric)
            .foregroundStyle(color ?? (muted ? p.inkMuted : p.ink))
    }
}

enum Haptic
{
    static func tap()
    {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    static func success()
    {
        UINotificationFeedbackGenerator().notificationOccurred(.success)
    }

    static func warning()
    {
        UINotificationFeedbackGenerator().notificationOccurred(.warning)
    }
}

/// Scales to 0.96 while held, springs back on release.
struct PressScaleStyle: ButtonStyle
{
    var dimWhenDisabled = true
    /// Reanimated's withSpring(1, { damping: 14, stiffness: 260 }). Reanimated 4
    /// fills in the rest from its default spring, so the mass is 4, not 1.
    static let release = Animation.interpolatingSpring(mass: 4, stiffness: 260, damping: 14)

    func makeBody(configuration: Configuration) -> some View
    {
        PressScaleBody(configuration: configuration, dim: dimWhenDisabled)
    }

    private struct PressScaleBody: View
    {
        @Environment(\.isEnabled) private var enabled
        let configuration: Configuration
        let dim: Bool

        var body: some View {
            configuration.label
                .contentShape(Rectangle())
                .scaleEffect(configuration.isPressed ? 0.96 : 1)
                .animation(configuration.isPressed
                           ? .easeInOut(duration: 0.09)
                           : PressScaleStyle.release,
                           value: configuration.isPressed)
                .opacity(!enabled && dim ? 0.45 : 1)
        }
    }
}

/// A tappable area with press scale and an optional haptic.
struct PressScale<Label: View>: View
{
    var haptic = true
    var dim = true
    let action: () -> Void
    @ViewBuilder var label: Label

    var body: some View {
        Button {
            if haptic {
                Haptic.tap()
            }
            action()
        } label: {
            label
        }
        .buttonStyle(PressScaleStyle(dimWhenDisabled: dim))
    }
}

/// Stroke icons in a 24×24 box — same glyphs as `mobile/src/components/Icon.tsx`.
enum Icon
{
    case camera, scale, settings, close, check, images
    case plus, minus, back, trash, flash, flashOff

    private var parts: [Path]
    {
        switch self {
        case .camera:
            return [
                SVGPath.parse("M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.3-1.8A1.5 1.5 0 0 1 10.6 3.5h2.8a1.5 1.5 0 0 1 1.2.7L15.9 6h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"),
                SVGPath.circle(cx: 12, cy: 12.5, r: 3.5),
            ]
        case .scale:
            return [
                SVGPath.rect(x: 3.5, y: 3.5, width: 17, height: 17, rx: 5),
                SVGPath.parse("M8.5 9.5a5 5 0 0 1 7 0"),
                SVGPath.parse("M12 9.5l1.2-1.6"),
            ]
        case .settings:
            return [
                SVGPath.parse("M4 8h9M17 8h3M4 16h3M11 16h9"),
                SVGPath.circle(cx: 15, cy: 8, r: 2),
                SVGPath.circle(cx: 9, cy: 16, r: 2),
            ]
        case .close:
            return [SVGPath.parse("M6.5 6.5l11 11M17.5 6.5l-11 11")]
        case .check:
            return [SVGPath.parse("M5 12.5l4.5 4.5L19 7.5")]
        case .images:
            return [
                SVGPath.rect(x: 3.5, y: 5, width: 17, height: 14, rx: 4),
                SVGPath.circle(cx: 9, cy: 10, r: 1.6),
                SVGPath.parse("M4.5 17l4.5-4 3.5 3 2.5-2 4.5 3.5"),
            ]
        case .flash:
            return [SVGPath.parse("M13 3.5L6 13h5l-1 7.5L17 11h-5z")]
        case .flashOff:
            return [
                SVGPath.parse("M13 3.5L10.6 7M9 9.3L6 13h5l-1 7.5 3.2-4.4M15.4 12.2L17 11h-3"),
                SVGPath.parse("M4.5 4.5l15 15"),
            ]
        case .plus:
            return [SVGPath.parse("M12 5.5v13M5.5 12h13")]
        case .minus:
            return [SVGPath.parse("M5.5 12h13")]
        case .back:
            return [SVGPath.parse("M14.5 5.5L8 12l6.5 6.5")]
        case .trash:
            return [SVGPath.parse("M5 7h14M10 7V5.5h4V7M7 7l.8 11.2A2 2 0 0 0 9.8 20h4.4a2 2 0 0 0 2-1.8L17 7")]
        }
    }

    func image(_ size: CGFloat = 22) -> some View
    {
        let w = 2 * size / 24
        return StrokeIconShape(parts: parts)
            .stroke(style: StrokeStyle(lineWidth: w, lineCap: .round, lineJoin: .round))
            .frame(width: size, height: size)
    }
}

enum ButtonKind
{
    case primary, soft, ghost, danger
}

struct NButton: View
{
    @Environment(\.palette) private var p
    let label: String
    var icon: Icon?
    var kind: ButtonKind = .primary
    var loading = false
    var disabled = false
    /// Content width with no side padding, left-aligned: the quiet text actions
    /// ("Retake", "Add details") that RN styles `alignSelf: flex-start`.
    var fit = false
    /// 60 by default; settings uses 44 and 48 for its small inline buttons.
    var minHeight: CGFloat = 60
    /// Side padding; space(6) by default, space(4) for settings' inline button.
    var padX: CGFloat = space(6)
    let action: () -> Void

    init(_ label: String, icon: Icon? = nil, kind: ButtonKind = .primary, loading: Bool = false,
         disabled: Bool = false, fit: Bool = false, minHeight: CGFloat = 60, padX: CGFloat = space(6),
         action: @escaping () -> Void)
    {
        self.label = label
        self.icon = icon
        self.kind = kind
        self.loading = loading
        self.disabled = disabled
        self.fit = fit
        self.minHeight = minHeight
        self.padX = padX
        self.action = action
    }

    var body: some View {
        // Disabled is solid grey with muted ink, never a faded orange (owner, 14 Nov 2026).
        let off = disabled && !loading
        let filled = kind == .primary || kind == .soft
        let bg: Color = off ? (filled ? p.sunk : .clear)
            : kind == .primary ? p.accent : kind == .soft ? p.accentSoft : .clear
        let fg: Color = off ? p.inkMuted
            : kind == .primary ? p.onAccent : kind == .danger ? p.danger : p.accent

        PressScale(dim: false, action: action) {
            ZStack {
                if loading {
                    ProgressView().tint(fg)
                } else {
                    HStack(spacing: space(2)) {
                        if let icon {
                            icon.image(22)
                        }
                        Text(label)
                            .font(.nunito(17, weight: .semibold))
                            .dynamicTypeSize(...TypeStyle.label.maxSize)
                    }
                    .foregroundStyle(fg)
                }
            }
            .frame(maxWidth: fit ? nil : .infinity, minHeight: minHeight)
            .padding(.horizontal, fit ? 0 : padX)
            .background(bg, in: RoundedRectangle(cornerRadius: Radius.chip, style: .continuous))
            .lift(p, kind == .primary && !off ? 1 : 0)
        }
        .disabled(disabled || loading)
        .accessibilityLabel(label)
        .frame(maxWidth: fit ? .infinity : nil, alignment: .leading)
    }
}

struct NChip: View
{
    @Environment(\.palette) private var p
    let label: String
    let selected: Bool
    var disabled = false
    let action: () -> Void

    var body: some View {
        PressScale(action: action) {
            Text(label)
                .type(.label)
                .foregroundStyle(selected ? p.onAccent : p.ink)
                .padding(.horizontal, space(4))
                .frame(minHeight: 44)
                .background(selected ? p.accent : p.sunk,
                            in: RoundedRectangle(cornerRadius: Radius.chip, style: .continuous))
        }
        .disabled(disabled)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

enum CardTone
{
    case surface, gold, accent
}

struct NCard<Content: View>: View
{
    @Environment(\.palette) private var p
    var tone: CardTone = .surface
    @ViewBuilder var content: Content

    var body: some View {
        let bg = tone == .gold ? p.goldSoft : tone == .accent ? p.accentSoft : p.surface
        VStack(alignment: .leading, spacing: 0) {
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(space(5))
        .background(bg, in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .lift(p, tone == .surface ? 1 : 0)
    }
}

/// The game's one badge: what the next log is worth. Gold, because gold is the game.
struct XpPill: View
{
    @Environment(\.palette) private var p
    let xp: Int

    var body: some View {
        Text("+\(xp) XP")
            .font(.nunito(13, weight: .bold).monospacedDigit())
            .dynamicTypeSize(...TypeStyle.small.maxSize)
            .foregroundStyle(p.onGold)
            .padding(.horizontal, space(3))
            .padding(.vertical, space(1))
            .background(p.gold, in: RoundedRectangle(cornerRadius: Radius.tag, style: .continuous))
    }
}

struct NIconButton: View
{
    @Environment(\.palette) private var p
    let icon: Icon
    let label: String
    var dark = false
    let action: () -> Void

    var body: some View {
        PressScale(action: action) {
            icon.image(22)
                .foregroundStyle(dark ? Color.white : p.ink)
                .frame(width: 44, height: 44)
                .background(dark ? Color.black.opacity(0.38) : p.sunk, in: Circle())
        }
        .accessibilityLabel(label)
    }
}

/// The nomnom mark in one colour: the app icon's viewfinder and bitten lemon,
/// with the bite cut out.
struct Mark: View
{
    var size: CGFloat = 64
    let color: Color

    var body: some View {
        Canvas { ctx, canvas in
            let k = canvas.width / SnapMark.box
            ctx.stroke(SnapMark.frame(k), with: .color(color),
                       style: StrokeStyle(lineWidth: 34 * k, lineCap: .round, lineJoin: .round))
            ctx.fill(SnapMark.lemon(k).subtracting(SnapMark.bite(k)), with: .color(color))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// The app icon itself, in its own colours: a green tile, a viewfinder and a
/// bitten lemon (design/phone-icons/render.py on the logo branch).
struct AppTile: View
{
    var size: CGFloat = 64

    var body: some View {
        Canvas { ctx, canvas in
            let k = canvas.width / 512
            let leaf = Color(red: 0x3B / 255, green: 0x75 / 255, blue: 0x29 / 255)
            let pith = Color(red: 0xFA / 255, green: 0xFB / 255, blue: 0xF3 / 255)
            let lemon = Color(red: 0xF2 / 255, green: 0xC6 / 255, blue: 0x3D / 255)
            let tile = Path(roundedRect: CGRect(x: 0, y: 0, width: 512 * k, height: 512 * k),
                            cornerRadius: 115 * k, style: .circular)
            ctx.fill(tile, with: .color(leaf))
            // The mark's box starts at 88 in the icon's 512 grid.
            ctx.translateBy(x: 88 * k, y: 88 * k)
            ctx.stroke(SnapMark.frame(k), with: .color(pith),
                       style: StrokeStyle(lineWidth: 34 * k, lineCap: .round, lineJoin: .round))
            ctx.fill(SnapMark.lemon(k).subtracting(SnapMark.bite(k)), with: .color(lemon))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// The Snap mark's shapes, in a 336-point box (the icon's 88...424).
private enum SnapMark
{
    static let box: CGFloat = 336

    private static func pt(_ x: CGFloat, _ y: CGFloat, _ k: CGFloat) -> CGPoint
    {
        CGPoint(x: (x - 88) * k, y: (y - 88) * k)
    }

    /// Four rounded viewfinder corners.
    static func frame(_ k: CGFloat) -> Path
    {
        var path = Path()
        let corners: [(CGPoint, CGPoint, CGPoint, CGPoint, CGPoint)] = [
            (pt(112, 192, k), pt(112, 152, k), pt(112, 112, k), pt(152, 112, k), pt(192, 112, k)),
            (pt(320, 112, k), pt(360, 112, k), pt(400, 112, k), pt(400, 152, k), pt(400, 192, k)),
            (pt(400, 320, k), pt(400, 360, k), pt(400, 400, k), pt(360, 400, k), pt(320, 400, k)),
            (pt(192, 400, k), pt(152, 400, k), pt(112, 400, k), pt(112, 360, k), pt(112, 320, k)),
        ]
        for (start, lineEnd, control, curveEnd, end) in corners {
            path.move(to: start)
            path.addLine(to: lineEnd)
            path.addQuadCurve(to: curveEnd, control: control)
            path.addLine(to: end)
        }
        return path
    }

    static func lemon(_ k: CGFloat) -> Path
    {
        let c = pt(256, 256, k)
        return Path(ellipseIn: CGRect(x: c.x - 100 * k, y: c.y - 100 * k, width: 200 * k, height: 200 * k))
    }

    static func bite(_ k: CGFloat) -> Path
    {
        let c = pt(334, 178, k)
        return Path(ellipseIn: CGRect(x: c.x - 42 * k, y: c.y - 42 * k, width: 84 * k, height: 84 * k))
    }
}

/// The screen-top row most pushed screens share: a back button and a title.
struct ScreenHeader<Trailing: View>: View
{
    let title: String
    var backDisabled = false
    let onBack: () -> Void
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(spacing: space(3)) {
            NIconButton(icon: .back, label: "Back", action: onBack)
                .disabled(backDisabled)
            T(title, .title)
            Spacer(minLength: 0)
            trailing
        }
    }
}

extension ScreenHeader where Trailing == EmptyView
{
    init(title: String, backDisabled: Bool = false, onBack: @escaping () -> Void)
    {
        self.init(title: title, backDisabled: backDisabled, onBack: onBack) { EmptyView() }
    }
}

/// Number formatting shared by every screen.
enum Fmt
{
    static func int(_ n: Int) -> String
    {
        n.formatted(.number)
    }

    static func time(_ iso: String) -> String
    {
        guard let d = API.date(from: iso) else {
            return ""
        }
        return d.formatted(date: .omitted, time: .shortened)
    }

    /// A number the way JavaScript prints it: `1` not `1.0`, `0.35` as is.
    static func js(_ x: Double) -> String
    {
        x == x.rounded() && abs(x) < 1e15 ? String(Int(x)) : String(x)
    }

    static func kg(_ kg: Double) -> String
    {
        String(format: "%.1f", kg)
    }
}

extension String
{
    /// The longest run of whole characters within `limit` UTF-16 units: the
    /// unit RN's maxLength and the server's limits count in.
    func prefixUTF16(_ limit: Int) -> String
    {
        var used = 0
        var out = ""
        for ch in self {
            used += ch.utf16.count
            if used > limit {
                break
            }
            out.append(ch)
        }
        return out
    }
}
