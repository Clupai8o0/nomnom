import SwiftUI

/// One screen, six steps: goal, screening, body, about you, movement, your number.
/// First run from home opens on the picture tour; edit mode from Settings skips it
/// and prefills via GET /profile.
struct OnboardingView: View
{
    @Environment(\.palette) private var p
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(Router.self) private var router
    @Environment(AppStore.self) private var store

    let editing: Bool

    @State private var tour: Bool
    @State private var step = 0
    @State private var goal: Goal = .KEEP
    @State private var screenNone = true
    @State private var screening: [Bool]
    @State private var screenStored = false
    @State private var showStored = false
    @State private var sex: Sex = .FEMALE
    @State private var birthYearText = ""
    @State private var heightMetric = true
    @State private var heightCmText = ""
    @State private var heightFtText = ""
    @State private var heightInText = ""
    @State private var weightMetric = true
    @State private var weightKgText = ""
    @State private var weightLbText = ""
    @State private var activity = 1
    @State private var aboutError: String?

    @State private var suggest: TargetOptions?
    @State private var suggestLoading = false
    @State private var suggestError: String?
    @State private var pace: Pace? = .STEADY
    @State private var clinicianKcalText = ""
    @State private var saving = false
    @State private var saveError: String?
    @State private var prefillLoading: Bool
    @State private var suggestRequest = 0
    @State private var savingGate = false
    @State private var alive = false
    @State private var didPrefill = false

    init(editing: Bool)
    {
        self.editing = editing
        _tour = State(initialValue: !editing)
        _screening = State(initialValue: Array(repeating: false, count: OnboardingData.screening.count))
        _prefillLoading = State(initialValue: editing)
    }

    private var noAutoTarget: Bool { !screenNone }

    private var answers: AboutYou
    {
        let birthYear = onboardingWhole(birthYearText) ?? 0
        var heightCm = 0.0
        if heightMetric {
            heightCm = onboardingRound1(onboardingNumber(heightCmText) ?? 0)
        } else {
            let ft = onboardingWhole(heightFtText) ?? 0
            let inch = onboardingWhole(heightInText) ?? 0
            heightCm = onboardingFtInToCm(ft: ft, inch: inch)
        }
        var weightKg = 0.0
        if weightMetric {
            weightKg = onboardingRound1(onboardingNumber(weightKgText) ?? 0)
        } else {
            weightKg = onboardingLbToKg(lb: onboardingNumber(weightLbText) ?? 0)
        }
        return AboutYou(sex: sex, birthYear: birthYear, heightCm: heightCm, weightKg: weightKg,
                        activity: activity, noAutoTarget: noAutoTarget)
    }

    var body: some View {
        Group {
            if prefillLoading {
                prefillBody
            } else if tour {
                OnboardingTour { tour = false }
            } else {
                questionsBody
            }
        }
        .background(p.ground.ignoresSafeArea())
        .onAppear {
            alive = true
            if editing, !didPrefill {
                didPrefill = true
                Task { await loadPrefill() }
            }
        }
        .onDisappear {
            alive = false
            router.holding = false
        }
        .onChange(of: saving) { _, on in
            router.holding = on
        }
    }

    private var prefillBody: some View
    {
        VStack {
            HStack {
                NIconButton(icon: .back, label: "Back") { router.back() }
                    .accessibilityIdentifier("onboarding-back")
                Spacer()
            }
            .padding(.horizontal, space(4))
            .frame(height: 56)
            Spacer()
            ProgressView().tint(p.accent)
            Spacer()
        }
    }

    private var questionsBody: some View
    {
        VStack(spacing: 0) {
            header
            ScrollView {
                stepContent
                    .padding(.horizontal, space(6))
                    .padding(.top, space(3))
                    .padding(.bottom, space(6))
            }
            .scrollDismissesKeyboard(.interactively)
            if showFooter {
                VStack(spacing: space(1)) {
                    footer
                }
                .padding(.horizontal, space(6))
                .padding(.top, space(3))
                .padding(.bottom, space(8))
            }
        }
    }

    private var header: some View
    {
        HStack {
            Group {
                NIconButton(
                    icon: .back,
                    label: step > 0 ? "Back" : editing ? "Close" : "Back to the pictures",
                    action: step > 0 ? goBack : leaveStepZero
                )
                .disabled(saving)
                .accessibilityIdentifier("onboarding-back")
            }
            .frame(width: 64, alignment: .leading)
            Spacer(minLength: 0)
            OnboardingDots(count: OnboardingData.steps, index: step,
                           testID: "onboarding-step",
                           accessibilityLabel: "Step \(step + 1) of \(OnboardingData.steps)")
            Spacer(minLength: 0)
            // A real slot even when empty, so the dots stay centred.
            ZStack(alignment: .trailing) {
                Color.clear.frame(height: 44)
                if !editing && step != 5 {
                    PressScale(action: { Task { await skipForNow() } }) {
                        T("Skip", .label, muted: true)
                            .frame(minWidth: 44, minHeight: 44)
                    }
                    .accessibilityLabel("Skip for now")
                    .accessibilityIdentifier("onboarding-skip")
                }
            }
            .frame(width: 64, alignment: .trailing)
        }
        .padding(.horizontal, space(4))
        .frame(height: 56)
    }

    @ViewBuilder
    private var stepContent: some View
    {
        VStack(alignment: .leading, spacing: space(5)) {
            switch step {
            case 0: goalStep
            case 1: screeningStep
            case 2: sexStep
            case 3: aboutStep
            case 4: movementStep
            case 5: numberStep
            default: EmptyView()
            }
        }
        .id(step)
        .transition(reduceMotion ? .identity : .asymmetric(
            insertion: .modifier(
                active: OnboardingStepEnter(active: false),
                identity: OnboardingStepEnter(active: true)
            ),
            removal: .identity
        ))
        .animation(reduceMotion ? nil : .timingCurve(0.23, 1, 0.32, 1, duration: 0.38), value: step)
    }

    private var showFooter: Bool
    {
        if step < 5 {
            return true
        }
        if suggestLoading || suggestError != nil || loseBlocked {
            return false
        }
        if suggest?.none == .NO_AUTO_TARGET || suggest?.none == .UNDER_19 {
            return true
        }
        return selectedOption != nil
    }

    @ViewBuilder
    private var footer: some View
    {
        if step < 5 {
            let label = step == 4 ? (goal == .TRACK ? "Start snapping" : "See my number") : "Continue"
            NButton(label, loading: saving && goal == .TRACK, action: goNext)
                .accessibilityIdentifier("onboarding-continue")
        } else if suggestLoading || suggestError != nil || loseBlocked {
            EmptyView()
        } else if suggest?.none == .NO_AUTO_TARGET {
            VStack(spacing: space(1)) {
                NButton("Save it, my doctor or dietitian set it", loading: saving) {
                    Task { await saveClinicianTarget() }
                }
                .accessibilityIdentifier("save-clinician-target")
                NButton("Just track", kind: .ghost, disabled: saving) {
                    Task { await switchGoalOnStep(.TRACK) }
                }
                .accessibilityIdentifier("no-auto-track")
            }
        } else if suggest?.none == .UNDER_19 {
            NButton("Just track", loading: saving) {
                Task { await switchGoalOnStep(.TRACK) }
            }
            .accessibilityIdentifier("under-19-track")
        } else if selectedOption != nil {
            VStack(spacing: space(1)) {
                NButton(editing ? "Use this number" : "Start snapping", loading: saving) {
                    Task { await saveWithTarget(apply: true, nav: editing ? .back : .home) }
                }
                .accessibilityIdentifier("use-suggested")
                NButton("I'll set my own", kind: .ghost, disabled: saving) {
                    Task { await saveWithTarget(apply: false, nav: editing ? .back : .settings) }
                }
                .accessibilityIdentifier("set-own")
            }
        }
    }

    // MARK: steps

    private var goalStep: some View
    {
        Group {
            OnboardingHeading(title: "What’s the goal?", bodyText: "Change it any time.")
            OnboardingTileRow(columns: 2) {
                ForEach(OnboardingData.goals) { g in
                    OnboardingTile(label: g.label, sub: g.subtitle, selected: goal == g.value,
                                   big: true, artName: g.artName, spoken: g.spoken,
                                   action: { goal = g.value }, testID: "goal-\(g.value.rawValue)")
                }
            }
            if editing {
                PressScale(action: { tour = true }) {
                    T("Replay intro", .label, color: p.accent)
                        .frame(minHeight: 44)
                        .padding(.horizontal, space(3))
                }
                .accessibilityLabel("Replay the intro")
                .accessibilityIdentifier("onboarding-replay-intro")
                .frame(maxWidth: .infinity)
            }
        }
    }

    private var screeningStep: some View
    {
        Group {
            OnboardingHeading(
                title: "Do any of these apply?",
                bodyText: "If one does, your doctor’s number beats ours."
            )
            VStack(spacing: space(2)) {
                ForEach(Array(OnboardingData.screening.enumerated()), id: \.offset) { i, label in
                    OnboardingCheckRow(label: label, checked: screening[i],
                                       action: { toggleScreening(i) }, testID: "screen-\(i)")
                }
                if showStored {
                    OnboardingCheckRow(label: "One of these applies", checked: screenStored,
                                       action: toggleStored, testID: "screen-stored")
                }
                OnboardingCheckRow(label: "None of these", checked: screenNone,
                                   action: selectNone, testID: "screen-none")
            }
            T("This only decides whether we suggest a number. We don’t save which one.", .small, muted: true)
                .padding(.top, -space(2))
        }
    }

    private var sexStep: some View
    {
        Group {
            OnboardingHeading(
                title: "Which formula fits?",
                bodyText: "Daily burn is worked out a little differently for each."
            )
            OnboardingTileRow {
                OnboardingTile(label: "Female", selected: sex == .FEMALE, action: { sex = .FEMALE },
                               testID: "sex-female")
                OnboardingTile(label: "Male", selected: sex == .MALE, action: { sex = .MALE },
                               testID: "sex-male")
                OnboardingTile(label: "Average", selected: sex == .AVERAGE, spoken: "Use the average",
                               action: { sex = .AVERAGE }, testID: "sex-average")
            }
            if sex == .AVERAGE {
                T("Averages both. Not tested on its own, so pick it if neither fits you.", .small, muted: true)
                    .padding(.top, -space(2))
            }
        }
    }

    private var aboutStep: some View
    {
        Group {
            OnboardingHeading(title: "About you", bodyText: "Your daily burn depends on these.")
            VStack(spacing: space(2)) {
                OnboardingField(label: "Born") {
                    TextField("", text: $birthYearText, prompt: Text("1990").foregroundStyle(p.inkMuted))
                        .keyboardType(.numberPad)
                        .modifier(OnboardingFieldInput())
                        .onChange(of: birthYearText) { _, v in
                            birthYearText = String(v.filter(\.isNumber).prefix(4))
                        }
                        .accessibilityLabel("Birth year")
                        .accessibilityIdentifier("birth-year")
                }
                OnboardingField(
                    label: "Height",
                    unit: OnboardingFieldUnit(
                        text: heightMetric ? "cm" : "ft·in",
                        onPress: toggleHeightUnit,
                        accessibilityLabel: heightMetric ? "Switch to feet and inches" : "Switch to centimeters",
                        testID: "height-unit-toggle"
                    )
                ) {
                    if heightMetric {
                        TextField("", text: $heightCmText, prompt: Text("170").foregroundStyle(p.inkMuted))
                            .keyboardType(.decimalPad)
                            .modifier(OnboardingFieldInput())
                            .accessibilityLabel("Height in centimeters")
                            .accessibilityIdentifier("height-cm")
                    } else {
                        HStack(spacing: space(1)) {
                            TextField("", text: $heightFtText, prompt: Text("5").foregroundStyle(p.inkMuted))
                                .keyboardType(.numberPad)
                                .modifier(OnboardingFieldInput(compact: true))
                                .onChange(of: heightFtText) { _, v in
                                    heightFtText = String(v.filter(\.isNumber))
                                }
                                .accessibilityLabel("Height feet")
                                .accessibilityIdentifier("height-ft")
                            T("ft", .small, muted: true)
                            TextField("", text: $heightInText, prompt: Text("7").foregroundStyle(p.inkMuted))
                                .keyboardType(.numberPad)
                                .modifier(OnboardingFieldInput(compact: true))
                                .onChange(of: heightInText) { _, v in
                                    heightInText = String(v.filter(\.isNumber))
                                }
                                .accessibilityLabel("Height inches")
                                .accessibilityIdentifier("height-in")
                            T("in", .small, muted: true)
                        }
                    }
                }
                OnboardingField(
                    label: "Weight",
                    unit: OnboardingFieldUnit(
                        text: weightMetric ? "kg" : "lb",
                        onPress: toggleWeightUnit,
                        accessibilityLabel: weightMetric ? "Switch to pounds" : "Switch to kilograms",
                        testID: "weight-unit-toggle"
                    )
                ) {
                    if weightMetric {
                        TextField("", text: $weightKgText, prompt: Text("70").foregroundStyle(p.inkMuted))
                            .keyboardType(.decimalPad)
                            .modifier(OnboardingFieldInput())
                            .accessibilityLabel("Weight in kilograms")
                            .accessibilityIdentifier("weight-kg")
                    } else {
                        TextField("", text: $weightLbText, prompt: Text("154").foregroundStyle(p.inkMuted))
                            .keyboardType(.decimalPad)
                            .modifier(OnboardingFieldInput())
                            .accessibilityLabel("Weight in pounds")
                            .accessibilityIdentifier("weight-lb")
                    }
                }
            }
            if let aboutError {
                T(aboutError, .small, color: p.danger)
                    .padding(.top, -space(2))
            }
        }
    }

    private var movementStep: some View
    {
        Group {
            OnboardingHeading(
                title: "Day to day",
                bodyText: "Most people are the first one. Pick the lowest that fits."
            )
            VStack(spacing: space(2)) {
                ForEach(OnboardingData.movement, id: \.level) { m in
                    OnboardingTile(
                        label: m.title,
                        sub: m.body,
                        selected: activity == m.level,
                        alignStart: true,
                        spoken: "\(m.title). \(m.body)",
                        movement: true,
                        action: { activity = m.level },
                        testID: "activity-\(m.level)"
                    )
                }
            }
            if let saveError, step == 4 {
                T(saveError, .small, color: p.danger)
                    .padding(.top, -space(2))
            }
        }
    }

    @ViewBuilder
    private var numberStep: some View
    {
        if suggestLoading {
            VStack {
                Spacer(minLength: space(20))
                ProgressView().tint(p.accent)
                Spacer(minLength: space(20))
            }
            .frame(minHeight: 280)
        } else if let suggestError {
            OnboardingHeading(title: "That didn’t load", bodyText: suggestError)
            NButton("Try again", kind: .soft) {
                Task { await loadSuggest(goal) }
            }
            .accessibilityIdentifier("suggest-retry")
        } else if suggest?.none == .NO_AUTO_TARGET {
            VStack(spacing: space(5)) {
                OnboardingHeading(
                    title: "Use your own number",
                    bodyText: "We won’t suggest one for you. If a doctor or dietitian gave you one, put it here."
                )
                OnboardingField(label: "Each day", unit: OnboardingFieldUnit(text: "kcal")) {
                    TextField("", text: $clinicianKcalText, prompt: Text("2000").foregroundStyle(p.inkMuted))
                        .keyboardType(.numberPad)
                        .modifier(OnboardingFieldInput())
                        .onChange(of: clinicianKcalText) { _, v in
                            clinicianKcalText = String(v.filter(\.isNumber).prefix(4))
                        }
                        .accessibilityLabel("Daily calories")
                        .accessibilityIdentifier("clinician-kcal")
                }
            }
        } else if suggest?.none == .UNDER_19 {
            OnboardingHeading(
                title: "Just tracking",
                bodyText: "nomnom doesn’t suggest numbers under 19. You can still log everything."
            )
        } else if loseBlocked {
            VStack(spacing: space(2)) {
                OnboardingHeading(
                    title: "Losing isn’t advised",
                    bodyText: "At your weight, we don’t suggest eating less. Pick another way in."
                )
                OnboardingTile(
                    label: "Keep", sub: "Stay steady", selected: false,
                    alignStart: true, big: true, spoken: "Keep my weight",
                    action: { Task { await switchGoalOnStep(.KEEP) } },
                    testID: "switch-keep"
                )
                OnboardingTile(
                    label: "Gain", sub: "Build up", selected: false,
                    alignStart: true, big: true, spoken: "Gain weight",
                    action: { Task { await switchGoalOnStep(.GAIN) } },
                    testID: "switch-gain"
                )
                OnboardingTile(
                    label: "Just track", sub: "No number", selected: false,
                    alignStart: true, big: true,
                    action: { Task { await switchGoalOnStep(.TRACK) } },
                    testID: "switch-track"
                )
            }
        } else if let opt = selectedOption {
            VStack(spacing: space(5)) {
                OnboardingBigNumber(kcal: opt.targetKcal)
                OnboardingHeading(
                    title: "Your starting number",
                    bodyText: opt.floorApplied && opt.kgPerWeek != nil
                        ? "That’s the lowest we suggest, so you’ll lose more slowly, about \(Fmt.js(opt.kgPerWeek!)) kg a week."
                        : "An estimate. Most people’s real number is within a couple of hundred of it, and logging shows yours."
                )
                if !paces.isEmpty {
                    VStack(spacing: space(2.5)) {
                        OnboardingTileRow {
                            ForEach(paces, id: \.pace) { pce in
                                let option = goalOptions.first { $0.pace == pce.pace }
                                let allowed = self.allowedPaces.contains(pce.pace)
                                OnboardingTile(
                                    label: pce.label,
                                    selected: pace == pce.pace,
                                    disabled: !allowed || option == nil,
                                    spoken: option != nil
                                        ? "\(pce.label), \(option!.targetKcal) kilocalories a day"
                                        : "\(pce.label), not suggested for you",
                                    action: { pace = pce.pace },
                                    testID: "pace-\(pce.pace.rawValue)"
                                )
                            }
                        }
                        if goal == .LOSE, let opt = selectedOption, opt.kgPerWeek != nil, !opt.floorApplied {
                            T("About \(Fmt.js(opt.kgPerWeek!)) kg a week", .small, muted: true, numeric: true)
                                .frame(maxWidth: .infinity)
                        }
                    }
                }
                T("\(opt.targetKj.formatted(.number)) kJ · about \(opt.proteinG) g protein a day", .small, muted: true, numeric: true)
                    .frame(maxWidth: .infinity)
            }
        }
        if let saveError, step == 5 {
            T(saveError, .small, color: p.danger)
                .padding(.top, -space(2))
        }
    }

  private var goalOptions: [TargetOption]
    {
        suggest?.options.filter { $0.goal == goal } ?? []
    }

    private var selectedOption: TargetOption?
    {
        if goal == .KEEP {
            return goalOptions.first { $0.goal == .KEEP }
        }
        if goal == .LOSE || goal == .GAIN {
            return goalOptions.first { $0.pace == pace } ?? goalOptions.first
        }
        return nil
    }

    private var allowedPaces: Set<Pace>
    {
        Set(goalOptions.filter { $0.goal == goal }.compactMap(\.pace))
    }

    private var paces: [(pace: Pace, label: String)]
    {
        if goal == .LOSE {
            return OnboardingData.losePace
        }
        if goal == .GAIN {
            return OnboardingData.gainPace
        }
        return []
    }

    private var loseBlocked: Bool
    {
        goal == .LOSE && suggest != nil && suggest?.none == nil
            && !(suggest?.options.contains { $0.goal == .LOSE } ?? false)
    }

    // MARK: actions

    private func leaveStepZero()
    {
        if editing {
            router.back()
        } else {
            tour = true
        }
    }

    private func toggleScreening(_ index: Int)
    {
        screening[index].toggle()
        screenNone = !screening.contains(true) && !screenStored
    }

    private func toggleStored()
    {
        screenStored.toggle()
        screenNone = !screenStored && !screening.contains(true)
    }

    private func selectNone()
    {
        screenNone = true
        screenStored = false
        screening = Array(repeating: false, count: screening.count)
    }

    private func toggleHeightUnit()
    {
        if heightMetric {
            if let cm = onboardingNumber(heightCmText) {
                let parts = onboardingCmToFtIn(cm: cm)
                heightFtText = String(parts.ft)
                heightInText = String(parts.inch)
            }
        } else if answers.heightCm > 0 {
            heightCmText = String(answers.heightCm)
        }
        heightMetric.toggle()
    }

    private func toggleWeightUnit()
    {
        if weightMetric {
            if let kg = onboardingNumber(weightKgText) {
                weightLbText = String(onboardingKgToLb(kg: kg))
            }
        } else if answers.weightKg > 0 {
            weightKgText = String(answers.weightKg)
        }
        weightMetric.toggle()
    }

    private func validateAbout() -> Bool
    {
        guard let year = Int(birthYearText) else {
            aboutError = "Birth year should be between \(OnboardingData.thisYear - 120) and \(OnboardingData.thisYear)."
            return false
        }
        if year < OnboardingData.thisYear - 120 || year > OnboardingData.thisYear {
            aboutError = "Birth year should be between \(OnboardingData.thisYear - 120) and \(OnboardingData.thisYear)."
            return false
        }
        if !answers.heightCm.isFinitePositive || answers.heightCm < 100 || answers.heightCm > 250 {
            aboutError = "Height should be between 100 and 250 cm."
            return false
        }
        if !answers.weightKg.isFinitePositive || answers.weightKg < 25 || answers.weightKg > 350 {
            aboutError = "Weight should be between 25 and 350 kg."
            return false
        }
        aboutError = nil
        return true
    }

    private func goNext()
    {
        if step == 3 && !validateAbout() {
            return
        }
        if step == 4 {
            if goal == .TRACK {
                Task { await finish(save: savePayload(apply: false), nav: editing ? .back : .home) }
                return
            }
            step = 5
            Task { await loadSuggest(goal) }
            return
        }
        if step < OnboardingData.steps - 1 {
            step += 1
        }
    }

    private func goBack()
    {
        guard !savingGate else {
            return
        }
        if step > 0 {
            step -= 1
            suggestRequest += 1
            suggest = nil
            suggestLoading = false
            suggestError = nil
            saveError = nil
        }
    }

    private func savePayload(apply: Bool, goal override: Goal? = nil, pace forcedPace: (set: Bool, value: Pace?) = (false, nil)) -> SaveProfileRequest
    {
        let g = override ?? goal
        let pce: Pace? = {
            if forcedPace.set {
                return forcedPace.value
            }
            return g == .KEEP || g == .TRACK ? nil : pace
        }()
        let prof = Profile(sex: answers.sex, birthYear: answers.birthYear, heightCm: answers.heightCm,
                           weightKg: answers.weightKg, activity: answers.activity, noAutoTarget: answers.noAutoTarget,
                           goal: g, pace: pce)
        return SaveProfileRequest(profile: prof, applyTarget: apply)
    }

    private enum FinishNav
    {
        case home, back, settings
    }

    private func finish(save: SaveProfileRequest, nav: FinishNav, extraTarget: Int? = nil) async
    {
        guard !savingGate else {
            return
        }
        savingGate = true
        saving = true
        saveError = nil
        defer {
            savingGate = false
            saving = false
        }
        do {
            try await API.saveProfile(save)
            if let kcal = extraTarget {
                _ = try await API.setTarget(SetTargetRequest(kcal: kcal, setByClinician: true))
            }
            _ = try? await store.refreshToday()
            guard alive else {
                return
            }
            switch nav {
            case .back:
                router.back()
            case .settings:
                router.replace(.settings)
            case .home:
                router.home()
                if AiConsent.needsPrompt {
                    router.push(.consent(.home))
                }
            }
        } catch let error as ApiFailure {
            if error.isUnauthorized {
                router.toSignIn()
                return
            }
            saveError = error.message
        } catch {
            saveError = "Couldn't save that."
        }
    }

    private func skipForNow() async
    {
        Keychain.set(StoreKey.onboardingSkipped, "1")
        router.back()
    }

    private func loadSuggest(_ nextGoal: Goal) async
    {
        if nextGoal == .TRACK {
            return
        }
        let mine = suggestRequest + 1
        suggestRequest = mine
        suggest = nil
        suggestLoading = true
        suggestError = nil
        do {
            let result = try await API.suggest(answers)
            guard mine == suggestRequest else {
                return
            }
            suggest = result
            let allowed: (Pace?) -> Bool = { candidate in
                result.options.contains { $0.goal == nextGoal && $0.pace == candidate }
            }
            if nextGoal == .LOSE {
                if let current = pace, allowed(current) {
                    pace = current
                } else {
                    pace = result.defaultLosePace
                }
            } else if nextGoal == .GAIN {
                if let current = pace, allowed(current) {
                    pace = current
                } else {
                    pace = .LEAN
                }
            } else {
                pace = nil
            }
        } catch let error as ApiFailure {
            guard mine == suggestRequest else {
                return
            }
            if error.isUnauthorized {
                router.toSignIn()
                return
            }
            suggestError = error.message
        } catch {
            guard mine == suggestRequest else {
                return
            }
            suggestError = "Couldn't load a suggestion."
        }
        if mine == suggestRequest {
            suggestLoading = false
        }
    }

    private func loadPrefill() async
    {
        defer { prefillLoading = false }
        do {
            let view = try await API.profile()
            let prof = view.profile
            let weight = view.latestWeightKg ?? prof?.weightKg
            if let prof {
                goal = prof.goal
                sex = prof.sex
                birthYearText = String(prof.birthYear)
                heightCmText = String(prof.heightCm)
                let parts = onboardingCmToFtIn(cm: prof.heightCm)
                heightFtText = String(parts.ft)
                heightInText = String(parts.inch)
                screenNone = !prof.noAutoTarget
                screenStored = prof.noAutoTarget
                showStored = prof.noAutoTarget
                activity = prof.activity
                if let pc = prof.pace {
                    pace = pc
                }
            }
            if let weight {
                weightKgText = String(weight)
                weightLbText = String(onboardingKgToLb(kg: weight))
            }
        } catch {
            // Edit mode still works with blanks.
        }
    }

    private func switchGoalOnStep(_ next: Goal) async
    {
        goal = next
        if next == .TRACK {
            await finish(save: savePayload(apply: false, goal: .TRACK, pace: (true, nil)), nav: editing ? .back : .home)
            return
        }
        step = 5
        await loadSuggest(next)
    }

    private func saveWithTarget(apply: Bool, nav: FinishNav) async
    {
        let pce = goal == .KEEP ? nil : pace
        var save = savePayload(apply: apply)
        save.profile.pace = pce
        await finish(save: save, nav: nav)
    }

    private func saveClinicianTarget() async
    {
        let kcal = onboardingWhole(clinicianKcalText) ?? 0
        if kcal < 800 || kcal > 6000 {
            saveError = "Pick a number between 800 and 6,000."
            return
        }
        await finish(
            save: savePayload(apply: false, pace: (true, nil)),
            nav: editing ? .back : .home,
            extraTarget: kcal
        )
    }
}

private struct OnboardingStepEnter: ViewModifier
{
    var active: Bool
    func body(content: Content) -> some View
    {
        content
            .opacity(active ? 1 : 0)
            .offset(y: active ? 0 : 18)
    }
}

private extension Double
{
    var isFinitePositive: Bool { isFinite && !isNaN }
}