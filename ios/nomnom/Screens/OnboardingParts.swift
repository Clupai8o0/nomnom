import SwiftUI

// Onboarding answer controls: tiles, check rows, fields, and pager dots.

enum OnboardingMedia
{
    static func url(name: String, ext: String) -> URL?
    {
        Bundle.main.url(forResource: name, withExtension: ext, subdirectory: "Onboarding")
            ?? Bundle.main.url(forResource: name, withExtension: ext)
    }

    static func image(_ name: String) -> Image?
    {
        guard let url = url(name: name, ext: "jpg"),
              let ui = UIImage(contentsOfFile: url.path) else {
            return nil
        }
        return Image(uiImage: ui)
    }
}

struct OnboardingGoalItem: Identifiable
{
    var id: Goal { value }
    let value: Goal
    let label: String
    let subtitle: String
    let spoken: String
    let artName: String
}

enum OnboardingData
{
    static let steps = 6
    static let thisYear = Calendar(identifier: .gregorian).component(.year, from: Date())

    static let goals: [OnboardingGoalItem] = [
        OnboardingGoalItem(value: .LOSE, label: "Lose", subtitle: "Eat a bit less",
                           spoken: "Lose weight", artName: "goal-lose"),
        OnboardingGoalItem(value: .KEEP, label: "Keep", subtitle: "Stay steady",
                           spoken: "Keep my weight", artName: "goal-keep"),
        OnboardingGoalItem(value: .GAIN, label: "Gain", subtitle: "Build up",
                           spoken: "Gain weight", artName: "goal-gain"),
        OnboardingGoalItem(value: .TRACK, label: "Just track", subtitle: "No number",
                           spoken: "Just track, no daily number", artName: "goal-track"),
    ]

    static let screening = [
        "Pregnant or breastfeeding",
        "Kidney disease",
        "Insulin or diabetes tablets",
        "Eating disorder, now or before",
        "A doctor or dietitian set my diet",
    ]

    static let movement: [(level: Int, title: String, body: String)] = [
        (1, "Mostly sitting", "Errands and chores, little exercise."),
        (2, "Some walking", "About an hour of brisk walking, or a job on your feet."),
        (3, "Active", "About two hours of walking and sport, or a busy standing job."),
        (4, "Very active", "Hard physical work, or 2+ hours of hard training."),
    ]

    static let losePace: [(pace: Pace, label: String)] = [
        (.GENTLE, "Gentle"),
        (.STEADY, "Steady"),
        (.FASTER, "Faster"),
    ]

    static let gainPace: [(pace: Pace, label: String)] = [
        (.LEAN, "Lean"),
        (.FASTER, "Faster"),
    ]
}

func onboardingRound1(_ n: Double) -> Double
{
    (n * 10).rounded() / 10
}

/// Reads a typed number whatever the decimal key gives (`70,5` or `70.5`).
func onboardingNumber(_ text: String) -> Double?
{
    guard let n = Double(text.replacingOccurrences(of: ",", with: ".")), n.isFinite else {
        return nil
    }
    return n
}

/// Reads a short whole number; anything past 4 digits is nonsense, not a crash.
func onboardingWhole(_ text: String) -> Int?
{
    text.count <= 4 ? Int(text) : nil
}

func onboardingCmToFtIn(cm: Double) -> (ft: Int, inch: Int)
{
    guard cm.isFinite, cm > 0, cm < 1000 else {
        return (0, 0)
    }
    let totalIn = Int((cm / 2.54).rounded())
    return (totalIn / 12, totalIn % 12)
}

func onboardingFtInToCm(ft: Int, inch: Int) -> Double
{
    onboardingRound1(Double(ft * 12 + inch) * 2.54)
}

func onboardingKgToLb(kg: Double) -> Double
{
    onboardingRound1(kg / 0.45359237)
}

func onboardingLbToKg(lb: Double) -> Double
{
    onboardingRound1(lb * 0.45359237)
}

struct OnboardingHeading: View
{
    @Environment(\.palette) private var p
    let title: String
    var bodyText: String?

    var body: some View {
        VStack(spacing: space(2.5)) {
            Text(title)
                .font(.fredoka(32))
                .tracking(-0.3)
                .multilineTextAlignment(.center)
                .foregroundStyle(p.ink)
                .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                .accessibilityAddTraits(.isHeader)
            if let bodyText {
                Text(bodyText)
                    .type(.body)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(p.inkMuted)
                    .frame(maxWidth: 300)
            }
        }
        .frame(maxWidth: .infinity)
    }
}

struct OnboardingDots: View
{
    @Environment(\.palette) private var p
    @Environment(\.colorScheme) private var scheme
    let count: Int
    let index: Int
    var testID: String?
    var accessibilityLabel: String?

    var body: some View {
        let future = scheme == .dark ? Color(hex: 0x3A342F) : p.sunk
        let done = p.inkMuted
        HStack(spacing: 7) {
            ForEach(0..<count, id: \.self) { i in
                OnboardingDot(accent: p.accent, past: i < index, current: i == index,
                              future: future, done: done)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibilityLabel ?? "")
        .modifier(OptionalAccessibilityID(id: testID))
    }
}

private struct OnboardingDot: View
{
    let accent: Color
    let past: Bool
    let current: Bool
    let future: Color
    let done: Color

    var body: some View {
        Circle()
            .fill(current ? accent : past ? done : future)
            .frame(width: 6, height: 6)
            .scaleEffect(current ? 1.5 : 1)
            .animation(.easeOut(duration: 0.36), value: current)
    }
}

private struct OptionalAccessibilityID: ViewModifier
{
    let id: String?
    func body(content: Content) -> some View
    {
        if let id {
            content.accessibilityIdentifier(id)
        } else {
            content
        }
    }
}

struct OnboardingTileRow<Content: View>: View
{
    var columns = 1
    @ViewBuilder let content: Content

    var body: some View {
        if columns == 2 {
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                content
            }
        } else {
            HStack(spacing: 8) {
                content
            }
            .frame(maxWidth: .infinity)
        }
    }
}

struct OnboardingTile: View
{
    @Environment(\.palette) private var p
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let label: String
    var sub: String?
    let selected: Bool
    var disabled = false
    var alignStart = false
    var big = false
    var artName: String?
    var spoken: String?
    /// Day-to-day movement rows: 64 pt min height, 16 pt horizontal padding.
    var movement = false
    let action: () -> Void
    var testID: String?

    @State private var tip: CGFloat = 0

    var body: some View {
        let shadow = (selected || disabled) ? 0 : 1
        PressScale(dim: true, action: action) {
            Group {
                if let artName {
                    artTile(artName: artName, shadow: shadow)
                } else {
                    plainTile(shadow: shadow)
                }
            }
        }
        .frame(maxWidth: .infinity)
        .disabled(disabled)
        .accessibilityLabel(spoken ?? label)
        .accessibilityAddTraits(selected ? .isSelected : [])
        .modifier(OptionalAccessibilityID(id: testID))
        .onChange(of: selected) { _, on in
            let target: CGFloat = on ? 1 : 0
            if reduceMotion {
                tip = target
            } else {
                withAnimation(.interpolatingSpring(mass: 4, stiffness: 220, damping: 12)) {
                    tip = target
                }
            }
        }
        .onAppear {
            tip = selected ? 1 : 0
        }
    }

  @ViewBuilder
    private func artTile(artName: String, shadow: Int) -> some View
    {
        VStack(alignment: .leading, spacing: 0) {
            Group {
                if let img = OnboardingMedia.image(artName) {
                    img
                        .resizable()
                        .scaledToFill()
                } else {
                    Color(hex: 0xF9F5EB)
                }
            }
            .aspectRatio(1.2, contentMode: .fit)
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .rotationEffect(.degrees(-2.5 * tip))
            .scaleEffect(1 + 0.04 * tip)
            VStack(alignment: .leading, spacing: 2) {
                Text(label)
                    .font(.fredoka(20))
                    .foregroundStyle(selected ? p.onAccent : p.ink)
                if let sub {
                    Text(sub)
                        .font(.nunito(12, weight: .semibold))
                        .foregroundStyle(selected ? p.onAccent : p.inkMuted)
                        .opacity(selected ? 0.8 : 1)
                }
            }
            .padding(.horizontal, 6)
            .padding(.top, 10)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(8)
        .padding(.bottom, 4)
        .background(selected ? p.accent : p.surface,
                    in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .lift(p, shadow)
    }

    private func plainTile(shadow: Int) -> some View
    {
        VStack(alignment: alignStart ? .leading : .center, spacing: 2) {
            Text(label)
                .font(big ? .fredoka(20) : .nunito(15, weight: .semibold))
                .foregroundStyle(selected ? p.onAccent : p.ink)
            if let sub {
                Text(sub)
                    .font(.nunito(12, weight: .semibold))
                    .foregroundStyle(selected ? p.onAccent : p.inkMuted)
                    .opacity(selected ? 0.8 : 1)
            }
        }
        .frame(maxWidth: .infinity, alignment: alignStart ? .leading : .center)
        .padding(.horizontal, movement ? 16 : (big ? 16 : 12))
        .padding(.vertical, 10)
        .frame(minHeight: movement ? 64 : (big ? 84 : 52))
        .background(selected ? p.accent : p.surface,
                    in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .lift(p, shadow)
    }
}

struct OnboardingCheckRow: View
{
    @Environment(\.palette) private var p
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let label: String
    let checked: Bool
    let action: () -> Void
    var testID: String?

  @State private var tickScale: CGFloat = 0.5
    @State private var tickOpacity: CGFloat = 0

    var body: some View {
        PressScale(action: action) {
            HStack(spacing: space(3)) {
                Text(label)
                    .font(.nunito(15, weight: .semibold))
                    .foregroundStyle(p.ink)
                    .frame(maxWidth: .infinity, alignment: .leading)
                ZStack {
                    RoundedRectangle(cornerRadius: 7, style: .continuous)
                        .fill(checked ? p.accent : p.sunk)
                        .frame(width: 22, height: 22)
                    Icon.check.image(14)
                        .foregroundStyle(p.onAccent)
                        .scaleEffect(tickScale)
                        .opacity(tickOpacity)
                }
            }
            .padding(.leading, 16)
            .padding(.trailing, 14)
            .padding(.vertical, 10)
            .frame(minHeight: 52)
            .background(p.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .lift(p, 1)
        }
        .accessibilityLabel(label)
        .accessibilityAddTraits(checked ? .isSelected : [])
        .modifier(OptionalAccessibilityID(id: testID))
        .onChange(of: checked) { _, on in
            if reduceMotion {
                tickScale = on ? 1 : 0.5
                tickOpacity = on ? 1 : 0
            } else if on {
                withAnimation(.interpolatingSpring(mass: 4, stiffness: 280, damping: 14)) {
                    tickScale = 1
                }
                withAnimation(.easeOut(duration: 0.16)) {
                    tickOpacity = 1
                }
            } else {
                tickScale = 0.5
                tickOpacity = 0
            }
        }
        .onAppear {
            if checked {
                tickScale = 1
                tickOpacity = 1
            }
        }
    }
}

struct OnboardingField<Content: View>: View
{
    @Environment(\.palette) private var p
    let label: String
    var unit: OnboardingFieldUnit?
    @ViewBuilder let content: Content

    var body: some View {
        HStack(alignment: .center, spacing: 6) {
            Text(label)
                .font(.nunito(15, weight: .bold))
                .foregroundStyle(p.inkMuted)
                .frame(maxWidth: .infinity, alignment: .leading)
            content
            if let unit {
                if let action = unit.onPress {
                    PressScale(action: action) {
                        Text(unit.text)
                            .font(.nunito(13, weight: .bold))
                            .foregroundStyle(p.ink)
                            .frame(minWidth: 48, minHeight: 40)
                            .background(p.sunk, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .accessibilityLabel(unit.accessibilityLabel ?? unit.text)
                    .modifier(OptionalAccessibilityID(id: unit.testID))
                } else {
                    Text(unit.text)
                        .font(.nunito(13, weight: .bold))
                        .foregroundStyle(p.inkMuted)
                        .padding(.leading, 6)
                }
            }
        }
        .padding(.leading, 16)
        .padding(.trailing, 8)
        .padding(.vertical, 8)
        .frame(minHeight: 60)
        .background(p.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .lift(p, 1)
    }
}

struct OnboardingFieldUnit
{
    let text: String
    var onPress: (() -> Void)?
    var accessibilityLabel: String?
    var testID: String?
}

struct OnboardingFieldInput: ViewModifier
{
    @Environment(\.palette) private var p
    var compact = false

    func body(content: Content) -> some View
    {
        content
            .font(.fredoka(22).monospacedDigit())
            .multilineTextAlignment(.trailing)
            .foregroundStyle(p.ink)
            .tint(p.accent)
            .frame(minWidth: compact ? 40 : 72)
            .padding(.vertical, 8)
            .padding(.horizontal, 6)
    }
}

/// The number on its soft gold round, counting up as it lands.
struct OnboardingBigNumber: View
{
    @Environment(\.palette) private var p
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let kcal: Int

    @State private var shown: Int
    @State private var grow: CGFloat
    @State private var countTask: Task<Void, Never>?

    init(kcal: Int)
    {
        self.kcal = kcal
        _shown = State(initialValue: kcal)
        _grow = State(initialValue: 0.6)
    }

    private var roundOpacity: CGFloat
    {
        min(1, grow * 1.4 - 0.4)
    }

    var body: some View {
        ZStack {
            Circle()
                .fill(p.goldSoft)
                .frame(width: 260, height: 260)
                .scaleEffect(grow)
                .opacity(roundOpacity)
            VStack(spacing: space(2)) {
                Text("About")
                    .font(.nunito(15, weight: .bold))
                    .foregroundStyle(p.inkMuted)
                Text(Fmt.int(shown))
                    .font(.fredoka(68))
                    .tracking(-1.2)
                    .monospacedDigit()
                    .foregroundStyle(p.ink)
                    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
                    .accessibilityIdentifier("suggested-kcal")
                    .accessibilityLabel("\(kcal.formatted(.number)) kilocalories a day")
                Text("kcal a day")
                    .font(.nunito(15, weight: .bold))
                    .foregroundStyle(p.inkMuted)
            }
        }
        .frame(height: 280)
        .onAppear { land(first: true) }
        .onChange(of: kcal) { _, next in
            land(first: false, target: next)
        }
        .onDisappear {
            countTask?.cancel()
        }
    }

    private func land(first: Bool, target: Int? = nil)
    {
        let goal = target ?? kcal
        if reduceMotion {
            shown = goal
            grow = 1
            return
        }
        if first {
            shown = goal
            grow = 0.6
            withAnimation(.interpolatingSpring(mass: 4, stiffness: 160, damping: 14)) {
                grow = 1
            }
            return
        }
        withAnimation(.interpolatingSpring(mass: 4, stiffness: 160, damping: 14)) {
            grow = 1
        }
        countTask?.cancel()
        let start = shown
        let t0 = Date()
        countTask = Task { @MainActor in
            while !Task.isCancelled {
                let t = min(1, Date().timeIntervalSince(t0) / 0.52)
                let eased = 1 - pow(1 - t, 4)
                shown = Int((Double(start) + Double(goal - start) * eased).rounded())
                if t >= 1 {
                    shown = goal
                    break
                }
                try? await Task.sleep(for: .milliseconds(16))
            }
        }
    }
}