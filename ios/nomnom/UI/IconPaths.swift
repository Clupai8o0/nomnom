import SwiftUI

/// Parses SVG path `d` strings and builds outline paths for stroke icons (24×24 viewBox).
enum SVGPath
{
    static func parse(_ d: String) -> Path
    {
        var path = Path()
        var lexer = Lexer(d)
        var cmd: Character?
        var pen = CGPoint.zero
        var subStart = CGPoint.zero

        while let command = lexer.nextCommand(fallback: cmd) {
            switch command {
            case "M":
                guard let x = lexer.nextNumber(), let y = lexer.nextNumber() else {
                    break
                }
                pen = CGPoint(x: x, y: y)
                subStart = pen
                path.move(to: pen)
                cmd = "L"
                while let lx = lexer.nextNumber(), let ly = lexer.nextNumber() {
                    pen = CGPoint(x: lx, y: ly)
                    path.addLine(to: pen)
                }
            case "m":
                guard let x = lexer.nextNumber(), let y = lexer.nextNumber() else {
                    break
                }
                pen = CGPoint(x: pen.x + x, y: pen.y + y)
                subStart = pen
                path.move(to: pen)
                cmd = "l"
                while let lx = lexer.nextNumber(), let ly = lexer.nextNumber() {
                    pen = CGPoint(x: pen.x + lx, y: pen.y + ly)
                    path.addLine(to: pen)
                }
            case "L":
                while let x = lexer.nextNumber(), let y = lexer.nextNumber() {
                    pen = CGPoint(x: x, y: y)
                    path.addLine(to: pen)
                }
                cmd = "L"
            case "l":
                while let x = lexer.nextNumber(), let y = lexer.nextNumber() {
                    pen = CGPoint(x: pen.x + x, y: pen.y + y)
                    path.addLine(to: pen)
                }
                cmd = "l"
            case "H":
                while let x = lexer.nextNumber() {
                    pen = CGPoint(x: x, y: pen.y)
                    path.addLine(to: pen)
                }
                cmd = "H"
            case "h":
                while let x = lexer.nextNumber() {
                    pen = CGPoint(x: pen.x + x, y: pen.y)
                    path.addLine(to: pen)
                }
                cmd = "h"
            case "V":
                while let y = lexer.nextNumber() {
                    pen = CGPoint(x: pen.x, y: y)
                    path.addLine(to: pen)
                }
                cmd = "V"
            case "v":
                while let y = lexer.nextNumber() {
                    pen = CGPoint(x: pen.x, y: pen.y + y)
                    path.addLine(to: pen)
                }
                cmd = "v"
            case "A":
                while let rx = lexer.nextNumber(),
                      let ry = lexer.nextNumber(),
                      let rot = lexer.nextNumber(),
                      let large = lexer.nextFlag(),
                      let sweep = lexer.nextFlag(),
                      let x = lexer.nextNumber(),
                      let y = lexer.nextNumber() {
                    let end = CGPoint(x: x, y: y)
                    addArc(to: &path, from: pen, rx: rx, ry: ry, rotation: rot,
                           largeArc: large, sweep: sweep, to: end)
                    pen = end
                }
                cmd = "A"
            case "a":
                while let rx = lexer.nextNumber(),
                      let ry = lexer.nextNumber(),
                      let rot = lexer.nextNumber(),
                      let large = lexer.nextFlag(),
                      let sweep = lexer.nextFlag(),
                      let dx = lexer.nextNumber(),
                      let dy = lexer.nextNumber() {
                    let end = CGPoint(x: pen.x + dx, y: pen.y + dy)
                    addArc(to: &path, from: pen, rx: rx, ry: ry, rotation: rot,
                           largeArc: large, sweep: sweep, to: end)
                    pen = end
                }
                cmd = "a"
            case "Z", "z":
                path.closeSubpath()
                pen = subStart
                cmd = nil
            default:
                break
            }
        }
        return path
    }

    static func circle(cx: CGFloat, cy: CGFloat, r: CGFloat) -> Path
    {
        var p = Path()
        p.addEllipse(in: CGRect(x: cx - r, y: cy - r, width: 2 * r, height: 2 * r))
        return p
    }

    static func rect(x: CGFloat, y: CGFloat, width w: CGFloat, height h: CGFloat, rx: CGFloat = 0) -> Path
    {
        let r = min(rx, w / 2, h / 2)
        if r <= 0 {
            var p = Path()
            p.addRect(CGRect(x: x, y: y, width: w, height: h))
            return p
        }
        return Path(roundedRect: CGRect(x: x, y: y, width: w, height: h),
                    cornerSize: CGSize(width: r, height: r))
    }

    // MARK: - Arcs (SVG F.6.5, circular, φ = 0)

    private static func addArc(
        to path: inout Path,
        from start: CGPoint,
        rx: CGFloat,
        ry: CGFloat,
        rotation: CGFloat,
        largeArc: Bool,
        sweep: Bool,
        to end: CGPoint)
    {
        _ = rotation
        var rx = abs(rx)
        var ry = abs(ry)

        if start == end || rx == 0 || ry == 0 {
            path.addLine(to: end)
            return
        }

        let x1p = (start.x - end.x) / 2
        let y1p = (start.y - end.y) / 2
        var rx2u = rx * rx
        var ry2u = ry * ry
        let lambda = (x1p * x1p) / rx2u + (y1p * y1p) / ry2u
        if lambda > 1 {
            let s = sqrt(lambda)
            rx *= s
            ry *= s
            rx2u = rx * rx
            ry2u = ry * ry
        }
        let sign: CGFloat = (largeArc == sweep) ? -1 : 1
        let num = rx2u * ry2u - rx2u * y1p * y1p - ry2u * x1p * x1p
        let den = rx2u * y1p * y1p + ry2u * x1p * x1p
        let coef = sign * sqrt(max(0, num / den))
        let cxp = coef * (rx * y1p / ry)
        let cyp = coef * (-ry * x1p / rx)
        let midX = (start.x + end.x) / 2
        let midY = (start.y + end.y) / 2
        let center = CGPoint(x: midX + cxp, y: midY + cyp)

        func angle(_ p: CGPoint) -> CGFloat
        {
            let v = CGPoint(x: (p.x - center.x) / rx, y: (p.y - center.y) / ry)
            return atan2(v.y, v.x)
        }
        // SVG sweep 1 runs toward increasing angles; `clockwise: true` in
        // Core Graphics runs toward decreasing ones, hence `!sweep` below.
        let theta1 = angle(start)
        var delta = angle(end) - theta1
        if sweep && delta < 0 {
            delta += 2 * .pi
        }
        if !sweep && delta > 0 {
            delta -= 2 * .pi
        }

        path.addArc(
            center: center,
            radius: rx,
            startAngle: Angle(radians: Double(theta1)),
            endAngle: Angle(radians: Double(theta1 + delta)),
            clockwise: !sweep)
    }

    // MARK: - Lexer

    private struct Lexer
    {
        let chars: [Character]
        var i = 0

        init(_ s: String)
        {
            chars = Array(s)
        }

        mutating func nextCommand(fallback: Character?) -> String?
        {
            skipSeparators()
            guard i < chars.count else {
                return nil
            }
            let c = chars[i]
            if "MmLlHhVvAaZz".contains(c) {
                i += 1
                return String(c)
            }
            // A bare number repeats the last command; anything else ends the path.
            guard c.isNumber || c == "-" || c == "+" || c == "." else {
                return nil
            }
            return fallback.map { String($0) }
        }

        mutating func nextNumber() -> CGFloat?
        {
            skipSeparators()
            guard i < chars.count else {
                return nil
            }
            let start = i
            if chars[i] == "-" || chars[i] == "+" {
                i += 1
            }
            var sawDigit = false
            var sawDot = false
            while i < chars.count {
                let c = chars[i]
                if c.isNumber {
                    sawDigit = true
                    i += 1
                }
                else if c == "." {
                    if sawDot {
                        break
                    }
                    sawDot = true
                    i += 1
                } else {
                    break
                }
            }
            if i < chars.count && (chars[i] == "e" || chars[i] == "E") {
                i += 1
                if i < chars.count && (chars[i] == "+" || chars[i] == "-") {
                    i += 1
                }
                while i < chars.count && chars[i].isNumber {
                    i += 1
                }
            }
            guard i > start else { return nil }
            return CGFloat(Double(String(chars[start..<i])) ?? .nan)
        }

        mutating func nextFlag() -> Bool?
        {
            skipSeparators()
            guard i < chars.count, chars[i] == "0" || chars[i] == "1" else { return nil }
            let f = chars[i] == "1"
            i += 1
            return f
        }

        mutating func skipSeparators()
        {
            while i < chars.count {
                let c = chars[i]
                if c.isWhitespace || c == "," {
                    i += 1
                } else {
                    break
                }
            }
        }
    }
}

/// One or more 24×24 paths combined and stroked for `Icon`.
struct StrokeIconShape: Shape
{
    let parts: [Path]

    func path(in rect: CGRect) -> Path
    {
        let t = CGAffineTransform(scaleX: rect.width / 24, y: rect.height / 24)
        var out = Path()
        for p in parts {
            out.addPath(p.applying(t))
        }
        return out
    }
}