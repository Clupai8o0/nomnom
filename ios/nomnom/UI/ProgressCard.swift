import SwiftUI

/// The game, on one card: the streak, the level, the week. Mechanics without
/// the costume: no badges, no flames, no confetti. The streak number is the
/// biggest thing on home, and logged days are gold because gold is the game.
/// Accent is only the ring around today while it still needs a log.
struct ProgressCard: View
{
    @Environment(\.palette) private var p
    let progress: Progress

    private static let letters = ["S", "M", "T", "W", "T", "F", "S"]

    private var streakLine: String {
        switch progress.streakState {
        case .UNSTARTED:
            return "Snap your first meal to start."
        case .BROKEN:
            return "Fresh start. Log anything today."
        case .AT_RISK:
            return "Missed yesterday. Log today and it holds."
        case .ACTIVE:
            if progress.streakDays >= progress.bestStreak {
                return progress.streakDays > 2 ? "Your best run yet." : "Every day you log adds one."
            }
            return "Best run: \(progress.bestStreak) days."
        }
    }

    private var fill: Double {
        progress.xpForLevel > 0 ? Double(progress.xpIntoLevel) / Double(progress.xpForLevel) : 0
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 0) {
                    T("\(progress.streakDays)", .display, numeric: true)
                        .accessibilityIdentifier("streak-days")
                    T("day streak", .label, muted: true)
                }
                Spacer(minLength: space(3))
                VStack(alignment: .trailing, spacing: space(2)) {
                    T("Level \(progress.level)", .title).accessibilityIdentifier("level")
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(p.ink.opacity(0.1))
                            Capsule().fill(p.ink)
                                .frame(width: geo.size.width * max(0.04, min(1, fill)))
                                .animation(.easeInOut(duration: 0.6), value: fill)
                        }
                    }
                    .frame(height: 8)
                    T("\(progress.xpForLevel - progress.xpIntoLevel) XP to \(progress.level + 1)", .small, muted: true, numeric: true)
                }
                .frame(width: 132)
                .padding(.top, space(2))
            }

            HStack {
                ForEach(Array(progress.last7.enumerated()), id: \.element.date) { index, day in
                    if index > 0 {
                        Spacer(minLength: 0)
                    }
                    dayColumn(day, isToday: index == progress.last7.count - 1)
                }
            }
            .padding(.top, space(5))

            T(streakLine, .small, muted: true).padding(.top, space(3))
        }
        .padding(space(5))
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(p.goldSoft, in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .accessibilityIdentifier("progress-card")
    }

    private func dayColumn(_ day: DayMark, isToday: Bool) -> some View
    {
        let logged = day.meals > 0 || day.weighed
        return VStack(spacing: space(1.5)) {
            ZStack {
                if isToday && !logged {
                    Circle().strokeBorder(p.accent, lineWidth: 2)
                } else {
                    Circle().fill(logged ? p.gold : p.ink.opacity(0.08))
                }
                if day.weighed {
                    Circle().fill(logged ? p.onGold : p.inkMuted).frame(width: 8, height: 8)
                }
            }
            .frame(width: 34, height: 34)
            T(Self.letters[weekday(day.date)], .small, muted: !isToday)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(isToday ? "Today" : day.date): \(logged ? "logged" : "nothing logged")\(day.weighed ? ", weighed" : "")")
    }

    private func weekday(_ iso: String) -> Int
    {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.dateFormat = "yyyy-MM-dd"
        f.timeZone = .current
        guard let d = f.date(from: iso) else {
            return 0
        }
        return Calendar(identifier: .gregorian).component(.weekday, from: d) - 1
    }
}
