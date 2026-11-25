import SwiftUI

/// Home. One huge Snap button first, because that is the app. Weigh-in under
/// it, then the streak and level, today's numbers and today's meals.
/// Everything else is one tap away or not in the app at all.
struct HomeView: View
{
    @Environment(\.palette) private var p
    @Environment(\.scenePhase) private var phase
    @Environment(Router.self) private var router
    @Environment(AppStore.self) private var store

    @State private var failure: String?

    /// The day turns over at 4am (lib/services/time.ts); refresh just after.
    private static let rolloverHour = 4

    var body: some View {
        let today = store.today
        ScrollView {
            VStack(alignment: .leading, spacing: space(4)) {
                HStack {
                    T("Today", .title)
                    Spacer()
                    NIconButton(icon: .settings, label: "Settings") { router.push(.settings) }
                        .accessibilityIdentifier("open-settings")
                }
                .padding(.bottom, space(1))

                if failure != nil && today != nil {
                    PressScale(haptic: false) { Task { await load() } } label: {
                        T("Couldn’t refresh, showing the last copy. Tap to retry.", .small, muted: true)
                    }
                    .accessibilityLabel("Couldn't refresh. Tap to retry")
                }

                snapHero(xp: XP.nextMeal(today))
                weighRow(today)

                if let failure, today == nil {
                    NCard {
                        T(failure, .label)
                        NButton("Try again", kind: .soft) { Task { await load() } }
                            .padding(.top, space(4))
                    }
                }

                if let today {
                    ProgressCard(progress: today.progress)
                    meals(today)
                    comingTeaser
                } else if failure == nil {
                    VStack(spacing: space(4)) {
                        RoundedRectangle(cornerRadius: Radius.card).fill(p.goldSoft).frame(height: 188)
                        RoundedRectangle(cornerRadius: Radius.card).fill(p.sunk).frame(height: 20)
                        RoundedRectangle(cornerRadius: Radius.card).fill(p.sunk).frame(height: 56)
                    }
                    .opacity(0.7)
                    .accessibilityLabel("Loading today")
                }
            }
            .padding(.horizontal, space(5))
            .padding(.top, space(3))
            .padding(.bottom, space(10))
        }
        .refreshable { await load() }
        .background(p.ground.ignoresSafeArea())
        .overlay { RewardMoment() }
        .onAppear { Task { await load() } }
        // Snap, meal and weigh fade in over home without hiding it, so home
        // gets no onAppear when they close; reload then instead.
        .onChange(of: router.cover == nil) { _, closed in
            if closed && router.path.isEmpty {
                Task { await load() }
            }
        }
        .onChange(of: phase) { _, next in
            if next == .active {
                Task { await load() }
            }
        }
        // Sitting open past 4am shows the new day. Re-armed after every attempt.
        .task(id: today?.date) {
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(secondsUntilRollover()))
                if Task.isCancelled {
                    return
                }
                await load()
            }
        }
    }

    private func load() async
    {
        let started = router.epoch
        do {
            try await store.refreshToday()
            _ = try? await store.refreshMe()
            failure = nil
            checkOnboarding()
        } catch {
            if error.isUnauthorized {
                if router.epoch == started && router.signedIn {
                    router.toSignIn()
                }
                return
            }
            failure = error.message
        }
    }

    /// First run: no profile yet opens onboarding, once per sign-in.
    private func checkOnboarding()
    {
        guard let token = store.beginOnboardingCheck() else {
            return
        }
        Task {
            if Keychain.get(StoreKey.onboardingSkipped) == "1" {
                store.endOnboardingCheck(token, done: true)
                return
            }
            do {
                let view = try await API.profile()
                guard store.sameSession(token) else {
                    store.endOnboardingCheck(token, done: false)
                    return
                }
                if view.profile == nil {
                    // Not over a screen the user has since opened (the stack or
                    // the camera/meal/weigh cover); the next home load retries.
                    guard router.path.isEmpty, router.cover == nil else {
                        store.endOnboardingCheck(token, done: false)
                        return
                    }
                    router.push(.onboarding(editing: false))
                }
                store.endOnboardingCheck(token, done: true)
            } catch {
                // Silent: home works without a profile; the next load retries.
                store.endOnboardingCheck(token, done: false)
            }
        }
    }

    private func secondsUntilRollover() -> Double
    {
        let cal = Calendar.current
        let now = Date()
        var next = cal.date(bySettingHour: Self.rolloverHour, minute: 0, second: 30, of: now) ?? now
        if next <= now {
            next = cal.date(byAdding: .day, value: 1, to: next) ?? now.addingTimeInterval(86_400)
        }
        return max(1, next.timeIntervalSince(now))
    }

    /// The button that is the app. Big, first, and it says what the next meal
    /// is worth, so the reward is visible before the tap.
    private func snapHero(xp: Int) -> some View
    {
        PressScale { router.openSnap(.meal) } label: {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top) {
                    Icon.camera.image(36)
                        .foregroundStyle(p.onAccent)
                        .frame(width: 72, height: 72)
                        .background(Color.white.opacity(0.18), in: Circle())
                    Spacer()
                    if xp > 0 {
                        XpPill(xp: xp).accessibilityIdentifier("snap-xp")
                    }
                }
                Spacer(minLength: space(6))
                T("Snap a meal", .display, color: p.onAccent)
                T("Photo in, calories out", .label, color: p.onAccent).padding(.top, space(1))
            }
            .padding(space(6))
            .frame(maxWidth: .infinity, minHeight: 232, alignment: .leading)
            .background(p.accent, in: RoundedRectangle(cornerRadius: Radius.sheet, style: .continuous))
            .lift(p, 2)
        }
        .accessibilityLabel(xp > 0 ? "Snap a meal, plus \(xp) XP" : "Snap a meal")
        .accessibilityIdentifier("snap-meal")
    }

    /// Weigh-in and today's weight are one thing, so they are one row.
    private func weighRow(_ today: TodayView?) -> some View
    {
        let weighIn = today?.weighIn
        let xp = XP.nextWeigh(today)
        let change = weighIn != nil ? changeText(today?.weekChangeKg) : nil
        return PressScale { router.openSnap(.scale) } label: {
            HStack(spacing: space(3)) {
                (weighIn != nil ? Icon.check : Icon.scale).image(22).foregroundStyle(p.ink)
                if let weighIn {
                    weighText {
                        Text("\(Fmt.kg(weighIn.kg)) kg")
                            .font(.nunito(17, weight: .semibold).monospacedDigit())
                            .foregroundStyle(p.ink)
                            .accessibilityIdentifier("weight")
                    } trailing: {
                        if let change {
                            T(change, .small, muted: true, numeric: true)
                        }
                    }
                } else {
                    weighText {
                        Text("Weigh in").font(.nunito(17, weight: .semibold)).foregroundStyle(p.ink)
                    } trailing: {
                        if xp > 0 && today != nil {
                            XpPill(xp: xp).accessibilityIdentifier("weigh-xp")
                        }
                    }
                }
            }
            .padding(.horizontal, space(6))
            .padding(.vertical, space(2))
            .frame(maxWidth: .infinity, minHeight: 64)
            .background(weighIn != nil ? p.sunk : p.surface,
                        in: RoundedRectangle(cornerRadius: Radius.chip, style: .continuous))
            .lift(p, weighIn != nil ? 0 : 1)
        }
        .accessibilityLabel(weighIn.map { "Weighed today, \(Fmt.kg($0.kg)) kilos. Weigh again" } ?? "Weigh in")
        .accessibilityIdentifier("weigh-in")
    }

    /// RN's wrapping row: both ends on one line when they fit, else stacked
    /// (space-between with one item per line puts each at the start).
    private func weighText<Leading: View, Trailing: View>(
        @ViewBuilder _ leading: () -> Leading,
        @ViewBuilder trailing: () -> Trailing
    ) -> some View
    {
        let lead = leading()
        let trail = trailing()
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: 0) {
                lead
                Spacer(minLength: space(3))
                trail
            }
            VStack(alignment: .leading, spacing: space(1)) {
                lead
                trail
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func changeText(_ change: Double?) -> String?
    {
        guard let change else {
            return nil
        }
        // JS Math.round: ties go up, so -0.05 rounds to 0 ("Same as last week").
        let rounded = (change * 10 + 0.5).rounded(.down) / 10
        if rounded == 0 {
            return "Same as last week"
        }
        return "\(rounded > 0 ? "+" : "−")\(String(format: "%.1f", abs(rounded))) this week"
    }

    /// Today's meals, headed by what they add up to. The list is the receipt for the number.
    private func meals(_ today: TodayView) -> some View
    {
        let count = today.meals.count
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                T(count == 0 ? "Meals" : count == 1 ? "1 meal" : "\(count) meals", .label)
                Spacer()
                T("\(Fmt.int(today.kcal)) kcal", .label, numeric: true).accessibilityIdentifier("kcal")
            }
            if let target = today.targetKcal {
                let fill = min(1, Double(today.kcal) / Double(max(target, 1)))
                let left = target - today.kcal
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(p.sunk)
                        Capsule().fill(p.ink).frame(width: geo.size.width * max(0.02, fill))
                    }
                }
                .frame(height: 6)
                .padding(.top, space(3))
                .padding(.bottom, space(2))
                T(left >= 0
                  ? "\(Fmt.int(left)) left of \(Fmt.int(target))"
                  : "\(Fmt.int(-left)) over \(Fmt.int(target))", .small, muted: true, numeric: true)
            } else if !today.justTracking {
                PressScale(haptic: false) { router.push(.settings) } label: {
                    T("Set a daily target", .small, color: p.accent).frame(minHeight: 44)
                }
            }

            VStack(alignment: .leading, spacing: 0) {
                if count == 0 {
                    T("Nothing yet today. Snap whatever you eat next.", .body, muted: true)
                } else {
                    ForEach(today.meals) { meal in
                        MealRow(meal: meal, photoVersion: store.photoVersion) {
                            router.push(.edit(mealId: meal.id))
                        }
                    }
                }
            }
            .padding(.top, space(3))
        }
        .padding(.top, space(3))
    }

    @ViewBuilder
    private var comingTeaser: some View
    {
        let waitlist = store.me?.features.filter { $0.status == "waitlist" } ?? []
        let pending = waitlist.filter { !$0.joined }
        if !pending.isEmpty {
            PressScale { router.push(.soon) } label: {
                HStack(spacing: space(4)) {
                    HStack(spacing: -space(2)) {
                        ForEach(Array(pending.prefix(3).enumerated()), id: \.element.id) { index, feature in
                            FeatureGlyph.forKey(feature.key).image(20)
                                .foregroundStyle(p.ink)
                                .frame(width: 36, height: 36)
                                .background(p.goldSoft, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                                .overlay {
                                    RoundedRectangle(cornerRadius: 11, style: .continuous)
                                        .strokeBorder(p.surface, lineWidth: 3)
                                }
                                .zIndex(Double(3 - index))
                        }
                    }
                    VStack(alignment: .leading, spacing: space(1)) {
                        T("Coming to nomnom", .label)
                        T(pending.prefix(3).map(\.title).joined(separator: ", "), .small, muted: true)
                    }
                    Spacer(minLength: 0)
                    ChevGlyph.image(20).foregroundStyle(p.inkMuted)
                }
                .padding(space(5))
                .frame(maxWidth: .infinity, minHeight: 84, alignment: .leading)
                .background(p.surface, in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
                .lift(p, 1)
            }
            .accessibilityLabel("Coming to nomnom")
            .accessibilityIdentifier("home-coming-soon")
        }
    }
}
