import SwiftUI
import UIKit

/// Daily target (manual or from your profile), just-track mode, how the game works,
/// and sign out.
struct SettingsView: View
{
    @Environment(\.palette) private var p
    @Environment(Router.self) private var router
    @Environment(AppStore.self) private var store

    @AppStorage("nomnom_theme") private var themeRaw = ThemeChoice.system.rawValue

    @State private var text = ""
    @State private var profileView: ProfileView?
    @State private var saving = false
    @State private var banner: (text: String, bad: Bool)?
    @State private var floorPrompt: FloorPrompt?
    @State private var profileLoaded = false
    /// Typed text survives a refresh landing underneath it.
    @State private var dirty = false
    @State private var alive = false

    private struct FloorPrompt
    {
        var floor: Int
        var kcal: Int
        var teen: Bool
    }

    private static let themes: [(ThemeChoice, String)] = [
        (.system, "Phone"),
        (.light, "Light"),
        (.dark, "Dark"),
    ]

    private var themeChoice: ThemeChoice {
        ThemeChoice(rawValue: themeRaw) ?? .system
    }

    private var profile: Profile? { profileView?.profile }
    private var suggestion: TargetOption? { profileView?.suggestion }
    private var tracking: Bool { profile?.goal == .TRACK }

    private var kcal: Int { Int(text) ?? 0 }
    private var valid: Bool {
        let k = kcal
        return k >= 800 && k <= 6000 && text.allSatisfy(\.isNumber) && !text.isEmpty
    }

    private var changed: Bool {
        valid && kcal != store.today?.targetKcal
    }

    private var showSuggestion: Bool {
        guard let suggestion else {
            return false
        }
        return suggestion.targetKcal != store.today?.targetKcal && !tracking
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: space(5)) {
                header
                dailyCaloriesCard
                if profile != nil {
                    justTrackRow
                }
                lookSection
                howItWorksSection
                butterflyRow
                NButton("Sign out", kind: .ghost) { Task { await signOut() } }
                    .accessibilityIdentifier("sign-out")
            }
            .padding(.horizontal, space(5))
            .padding(.top, space(3))
            .padding(.bottom, space(8))
        }
        .scrollDismissesKeyboard(.interactively)
        .background(p.ground.ignoresSafeArea())
        .onAppear {
            alive = true
            if !dirty {
                text = store.today?.targetKcal.map(String.init) ?? ""
            }
            Task { await load() }
        }
        .onDisappear {
            alive = false
            dirty = false
        }
        .onChange(of: store.today?.targetKcal) { _, target in
            if !dirty {
                text = target.map(String.init) ?? ""
            }
        }
    }

    private var header: some View
    {
        HStack {
            NIconButton(icon: .back, label: "Back") { router.back() }
                .accessibilityIdentifier("settings-back")
            T("Settings", .title)
                .frame(maxWidth: .infinity)
            Color.clear.frame(width: 44, height: 44)
        }
    }

    private var dailyCaloriesCard: some View
    {
        NCard {
            T("Daily calories", .label)
            T("A guide on the home screen. Going over never touches your streak.", .small, muted: true)
                .padding(.top, space(1))

            if tracking {
                T("Just tracking. The home screen shows no daily number.", .body)
                    .padding(.top, space(4))
                NButton("Show a daily number", kind: .soft) { openOnboarding() }
                    .padding(.top, space(3))
                    .accessibilityIdentifier("show-daily-number")
            } else {
                targetEditor
            }

            if profile == nil || !tracking {
                PressScale(action: openOnboarding) {
                    T(profile != nil ? "Recalculate" : "Get a suggested number", .small, color: p.accent)
                }
                .accessibilityLabel(profile != nil ? "Recalculate suggested number" : "Get a suggested number")
                .frame(minHeight: 44, alignment: .leading)
                .padding(.top, space(2))
                .accessibilityIdentifier("open-onboarding")
            }
        }
    }

    @ViewBuilder
    private var targetEditor: some View
    {
        if showSuggestion, let suggestion {
            HStack {
                T("Suggested: about \(Fmt.int(suggestion.targetKcal))", .small, muted: true, numeric: true)
                    .accessibilityIdentifier("suggested-line")
                Spacer(minLength: space(3))
                NButton("Use it", kind: .soft, loading: saving, minHeight: 44, padX: space(4)) { Task { await applySuggestion() } }
                    .fixedSize(horizontal: true, vertical: false)
                    .accessibilityIdentifier("use-suggestion")
            }
            .padding(.top, space(4))
        }

        HStack(spacing: space(3)) {
            TextField(
                "",
                // Only typing marks the field dirty; code filling it in doesn't.
                text: Binding(get: { text }, set: { text = $0; dirty = true }),
                prompt: Text("2000").foregroundStyle(p.inkMuted)
            )
            .keyboardType(.numberPad)
            .font(.fredoka(26))
            .foregroundStyle(p.ink)
            .tint(p.accent)
            .multilineTextAlignment(.leading)
            .padding(.horizontal, space(4))
            .frame(width: 128)
            .frame(minHeight: 56)
            .background(p.sunk, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
            .accessibilityLabel("Daily calories")
            .accessibilityIdentifier("target-kcal")
            .onChange(of: text) { _, value in
                floorPrompt = nil
                let filtered = String(value.filter(\.isNumber).prefix(4))
                if filtered != value {
                    text = filtered
                }
            }

            T("kcal a day", .label, muted: true)
        }
        .padding(.top, space(4))

        if let floorPrompt {
            VStack(alignment: .leading, spacing: space(3)) {
                T(floorPrompt.teen
                  ? "nomnom only sets a number under 19 if a doctor or dietitian gave it. Did they?"
                  : "\(Fmt.int(floorPrompt.kcal)) is under \(Fmt.int(floorPrompt.floor)), the lowest we suggest. Did a doctor or dietitian set it?",
                  .small)
                HStack(spacing: space(3)) {
                    NButton("Yes", kind: .soft, loading: saving, minHeight: 48) {
                        Task { await saveTarget(setByClinician: true, kcal: floorPrompt.kcal) }
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityIdentifier("floor-yes")
                    NButton("No", kind: .ghost, minHeight: 48) {
                        self.floorPrompt = nil
                        banner = (text: "Kept your current number. Talk to a doctor before going lower.", bad: false)
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityIdentifier("floor-no")
                }
            }
            .padding(.top, space(3))
        }

        if let banner {
            T(banner.text, .small, color: banner.bad ? p.danger : p.accent)
                .padding(.top, space(3))
        }

        NButton("Save target", kind: .soft, loading: saving, disabled: !changed || !profileLoaded) {
            trySave()
        }
        .padding(.top, space(4))
        .accessibilityIdentifier("target-save")
    }

    private var justTrackRow: some View
    {
        HStack(spacing: space(4)) {
            VStack(alignment: .leading, spacing: space(1)) {
                T("Just track", .label)
                T("Hide the daily number", .small, muted: true)
            }
            Spacer(minLength: 0)
            Toggle("", isOn: Binding(
                get: { tracking },
                set: { on in Task { await toggleTrack(on: on) } }
            ))
            .labelsHidden()
            .tint(p.accent)
            .frame(minWidth: 44, minHeight: 44)
            .accessibilityLabel("Just track, hide the daily number")
            .accessibilityIdentifier("just-track-switch")
        }
        .padding(.horizontal, space(1))
    }

    private var lookSection: some View
    {
        VStack(alignment: .leading, spacing: space(3)) {
            T("Look", .label)
                .padding(.horizontal, space(1))
            HStack(spacing: space(2)) {
                ForEach(Self.themes, id: \.0) { choice, label in
                    NChip(label: label, selected: themeChoice == choice) {
                        themeRaw = choice.rawValue
                    }
                    .accessibilityAddTraits(.isButton)
                    .accessibilityIdentifier("theme-\(choice.rawValue)")
                }
            }
            .accessibilityElement(children: .contain)
            .accessibilityLabel("Theme")
        }
    }

    private var howItWorksSection: some View
    {
        VStack(alignment: .leading, spacing: space(2)) {
            T("How the game works", .label)
            T(
                "Each meal you log is 10 XP (up to five a day), a weigh-in is 10, and doing both earns 10 more. Any log keeps your streak alive, and one missed day is forgiven.",
                .small,
                muted: true
            )
        }
        .padding(.horizontal, space(1))
    }

    private var butterflyRow: some View
    {
        PressScale {
            let url = URL(string: "tel:1800334673")!
            UIApplication.shared.open(url) { ok in
                if !ok {
                    banner = (text: "Call Butterfly on 1800 33 4673.", bad: true)
                }
            }
        } label: {
            SettingsFlowLayout(spacing: 0) {
                T("Food feeling hard? Butterfly: ", .small, muted: true)
                T("1800 33 4673", .small, color: p.accent, numeric: true)
            }
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        }
        .accessibilityLabel("Call Butterfly helpline")
        .padding(.horizontal, space(1))
        .accessibilityIdentifier("butterfly-helpline")
    }

    private func targetFloor(_ sex: Sex?) -> Int
    {
        switch sex {
        case .FEMALE: 1200
        case .MALE: 1500
        default: 1350
        }
    }

    private func setBanner(_ text: String?, bad: Bool = true)
    {
        banner = text.map { ($0, bad) }
    }

    private func load() async
    {
        setBanner(nil)
        floorPrompt = nil
        Task { _ = try? await store.refreshToday() }
        do {
            profileView = try await API.profile()
            guard alive else {
                return
            }
            profileLoaded = true
        } catch {
            guard alive else {
                return
            }
            if error.isUnauthorized {
                router.toSignIn()
                return
            }
            profileLoaded = false
            setBanner("Couldn't load your details, so saving is paused. Open Settings again to retry.")
        }
    }

    private func applySuggestion() async
    {
        guard let profile else {
            return
        }
        saving = true
        setBanner(nil)
        defer {
            saving = false
        }
        do {
            try await API.saveProfile(SaveProfileRequest(profile: profile, applyTarget: true))
            dirty = false
            if let suggestion {
                text = String(suggestion.targetKcal)
            }
            _ = try? await store.refreshToday()
            await load()
            guard alive else {
                return
            }
            setBanner("Saved. It applies from today.", bad: false)
        } catch {
            guard alive else {
                return
            }
            if error.isUnauthorized {
                router.toSignIn()
                return
            }
            setBanner(error.message)
        }
    }

    private func saveTarget(setByClinician: Bool, kcal: Int) async
    {
        guard (800...6000).contains(kcal) else {
            setBanner("Pick a number between 800 and 6,000.")
            return
        }
        saving = true
        setBanner(nil)
        floorPrompt = nil
        defer {
            saving = false
        }
        do {
            try await API.setTarget(SetTargetRequest(kcal: kcal, setByClinician: setByClinician))
            // Reload: a clinician number ends suggestions, so the old one must go.
            dirty = false
            await load()
            guard alive else {
                return
            }
            setBanner("Saved. It applies from today.", bad: false)
        } catch {
            guard alive else {
                return
            }
            if error.isUnauthorized {
                router.toSignIn()
                return
            }
            if error.code == "INVALID_INPUT" {
                setBanner(error.message)
                return
            }
            setBanner(error.message)
        }
    }

    private func trySave()
    {
        guard valid else {
            setBanner("Pick a number between 800 and 6,000.")
            return
        }
        let value = kcal
        let floor = targetFloor(profile?.sex)
        // Same rule as the server: under 19 (birth year uncertain by one), any
        // number needs a doctor or dietitian behind it.
        let gregorian = Calendar(identifier: .gregorian)
        let teen = profile.map { gregorian.component(.year, from: Date()) - $0.birthYear - 1 < 19 } ?? false
        if value < floor || teen {
            floorPrompt = FloorPrompt(floor: floor, kcal: value, teen: teen)
            return
        }
        Task { await saveTarget(setByClinician: false, kcal: value) }
    }

    private func toggleTrack(on: Bool) async
    {
        guard let profile else {
            return
        }
        if !on {
            // Leaving "just track" means choosing a goal (and, under 19, being told
            // there's no number), so ask again rather than guess KEEP.
            openOnboarding()
            return
        }
        saving = true
        setBanner(nil)
        defer {
            saving = false
        }
        var updated = profile
        updated.goal = .TRACK
        updated.pace = nil
        do {
            try await API.saveProfile(SaveProfileRequest(profile: updated, applyTarget: false))
            _ = try? await store.refreshToday()
            await load()
        } catch {
            guard alive else {
                return
            }
            if error.isUnauthorized {
                router.toSignIn()
                return
            }
            setBanner(error.message)
        }
    }

    private func signOut() async
    {
        await Session.signOut()
        store.signedOut()
        router.toSignIn()
    }

    private func openOnboarding()
    {
        // Always edit mode from here: no Skip, and finishing returns to Settings.
        router.push(.onboarding(editing: true))
    }
}

/// A row that wraps whole pieces onto the next line, like RN's flexWrap.
private struct SettingsFlowLayout: Layout
{
    let spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize
    {
        let rows = arrange(width: proposal.width ?? .infinity, subviews: subviews)
        let widest = rows.map(\.width).max() ?? 0
        let height = rows.map(\.height).reduce(0, +) + spacing * CGFloat(max(0, rows.count - 1))
        return CGSize(width: proposal.width ?? widest, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ())
    {
        var y = bounds.minY
        for row in arrange(width: bounds.width, subviews: subviews) {
            var x = bounds.minX
            for (index, size) in row.items {
                subviews[index].place(at: CGPoint(x: x, y: y + (row.height - size.height) / 2),
                                      proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
            y += row.height + spacing
        }
    }

    private struct Row
    {
        var items: [(Int, CGSize)] = []
        var width: CGFloat = 0
        var height: CGFloat = 0
    }

    private func arrange(width: CGFloat, subviews: Subviews) -> [Row]
    {
        var rows: [Row] = []
        var row = Row()
        for index in subviews.indices {
            let size = subviews[index].sizeThatFits(ProposedViewSize(width: width, height: nil))
            if !row.items.isEmpty && row.width + spacing + size.width > width {
                rows.append(row)
                row = Row()
            }
            row.width += (row.items.isEmpty ? 0 : spacing) + size.width
            row.height = max(row.height, size.height)
            row.items.append((index, size))
        }
        if !row.items.isEmpty {
            rows.append(row)
        }
        return rows
    }
}
