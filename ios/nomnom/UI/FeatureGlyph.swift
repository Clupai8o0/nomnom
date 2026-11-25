import SwiftUI

/// Glyphs for server feature keys (waitlist and plus perks).
enum FeatureGlyph
{
    case coach, voice, label, insights, sync, plug, sparkle

    static func forKey(_ key: String) -> FeatureGlyph
    {
        switch key {
        case "coach":
            return .coach
        case "voice":
            return .voice
        case "label":
            return .label
        case "insights":
            return .insights
        case "sync", "mcp":
            return key == "sync" ? .sync : .plug
        default:
            return .sparkle
        }
    }

    private var parts: [Path]
    {
        switch self {
        case .coach:
            return [
                SVGPath.parse("M4 17l5-5 4 3 7-8"),
                SVGPath.circle(cx: 20, cy: 7, r: 1.6),
            ]
        case .voice:
            return [
                SVGPath.parse("M9 3h6v11a3 3 0 01-6 0V3z"),
                SVGPath.parse("M5.5 11a6.5 6.5 0 0013 0M12 17.5V21"),
            ]
        case .label:
            return [
                SVGPath.rect(x: 5, y: 3, width: 14, height: 18, rx: 3),
                SVGPath.parse("M8.5 8h7M8.5 12h7M8.5 16h4"),
            ]
        case .insights:
            return [
                SVGPath.circle(cx: 6, cy: 16, r: 2.2),
                SVGPath.circle(cx: 12, cy: 9, r: 2.2),
                SVGPath.circle(cx: 18, cy: 13, r: 2.2),
                SVGPath.parse("M6 16l6-7 6 4"),
            ]
        case .sync:
            return [
                SVGPath.parse("M19 8a7.5 7.5 0 00-13.2-1.8M5 16a7.5 7.5 0 0013.2 1.8"),
                SVGPath.parse("M19 3.5V8h-4.5M5 20.5V16h4.5"),
            ]
        case .plug:
            return [
                SVGPath.parse("M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0V8zM12 17v4"),
            ]
        case .sparkle:
            return [
                SVGPath.circle(cx: 12, cy: 12, r: 2.2),
                SVGPath.circle(cx: 6, cy: 8, r: 1.4),
                SVGPath.circle(cx: 18, cy: 16, r: 1.4),
            ]
        }
    }

    func image(_ size: CGFloat = 26) -> some View
    {
        let w = 2 * size / 24
        return StrokeIconShape(parts: parts)
            .stroke(style: StrokeStyle(lineWidth: w, lineCap: .round, lineJoin: .round))
            .frame(width: size, height: size)
    }
}

/// Chevron for settings rows.
enum ChevGlyph
{
    static func image(_ size: CGFloat = 20) -> some View
    {
        let parts = [SVGPath.parse("M9 6l6 6-6 6")]
        let w = 2 * size / 24
        return StrokeIconShape(parts: parts)
            .stroke(style: StrokeStyle(lineWidth: w, lineCap: .round, lineJoin: .round))
            .frame(width: size, height: size)
    }
}