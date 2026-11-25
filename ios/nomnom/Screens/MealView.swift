import SwiftUI

/// Photo in, number out. The model's best guess shows at once with its
/// questions already answered the likely way, so the fastest log is one tap
/// on "Log it". Answering a question is arithmetic here — no second call.
struct MealView: View
{
    @Environment(\.palette) private var p
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(Router.self) private var router
    @Environment(AppStore.self) private var store

    let source: MealSource

    private enum MealPhase: Equatable
    {
        case describe
        case reading(step: ReadingStep)
        case draft(MealDraft)
        case notFood
        case failed(message: String)
    }

    fileprivate enum ReadingStep: Equatable
    {
        case preparing
        case looking
    }

    @State private var phase: MealPhase
    @State private var choices: [Int] = []
    @State private var typing = false
    @State private var typed = ""
    @State private var note = ""
    @State private var showDetails = false
    @State private var reEstimating = false
    @State private var reEstimateError: String?
    @State private var fromDescribe = false
    @State private var saving = false
    @State private var saveProblem: String?
    @State private var uploadURL: URL?
    @State private var uploadInput: PhotoInput?
    @State private var estimateSeq = 0
    @State private var analyzeAttempt = 0
    @State private var locked = false
    @State private var alive = false
    @State private var pending: LogMealRequest?
    @State private var lastAnalyze: AnalyzeMealRequest?
    /// The original photo, decoded once at screen size.
    @State private var preview: UIImage?
    @FocusState private var noteFocused: Bool
    @FocusState private var kcalFocused: Bool

    /// Refs: state updates are too slow for double-tap guards.
    @State private var inFlight = false
    @State private var reEstimateBusy = false

    private var hasPhoto: Bool {
        if case .photo = source { return true }
        return false
    }

    private var photoURL: URL? {
        if case .photo(let url) = source { return url }
        return nil
    }

    init(source: MealSource)
    {
        self.source = source
        if AiConsent.value != true {
            _phase = State(initialValue: .draft(typedDraft()))
            _typing = State(initialValue: true)
            return
        }
        switch source {
        case .photo:
            _phase = State(initialValue: .reading(step: .preparing))
        case .describe:
            _phase = State(initialValue: .describe)
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            ScrollViewReader { scroll in
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        photoHeader
                        phaseContent(scroll: scroll)
                            .animation(phaseAnimation, value: phaseKind)
                    }
                    .padding(.horizontal, space(5))
                    .padding(.top, space(3))
                    .padding(.bottom, space(8))
                }
                .scrollDismissesKeyboard(.interactively)
                .onChange(of: noteFocused) { _, focused in
                    if focused {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                            withAnimation {
                                scroll.scrollTo("meal-details", anchor: .top)
                            }
                        }
                    }
                }
                .onChange(of: kcalFocused) { _, focused in
                    if focused {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                            withAnimation {
                                scroll.scrollTo("meal-typed-field", anchor: .center)
                            }
                        }
                    }
                }
            }
            if currentDraft != nil {
                logFooter
            }
        }
        .background(p.ground.ignoresSafeArea())
        .onAppear {
            alive = true
        }
        .onDisappear {
            alive = false
            router.holding = false
            backgroundResendIfNeeded()
        }
        .onChange(of: saving) { _, saving in
            router.holding = saving
        }
        .onChange(of: typing) { _, isTyping in
            if isTyping {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
                    kcalFocused = true
                }
            }
        }
        .task(id: analyzeAttempt) {
            await analyzePhotoIfNeeded()
        }
        .task(id: photoURL) {
            guard let url = photoURL, preview == nil else {
                return
            }
            let image = await Photos.preview(contentsOf: url, maxPixel: Photos.previewMaxPixel)
            withAnimation(.easeInOut(duration: 0.12)) {
                preview = image
            }
        }
        .onChange(of: note) { _, text in
            // The server's limit is 500 UTF-16 units, as RN's maxLength counts.
            if text.utf16.count > 500 {
                note = text.prefixUTF16(500)
            }
        }
    }

    // MARK: - chrome

    private var photoHeader: some View
    {
        ZStack(alignment: .topTrailing) {
            Group {
                if photoURL != nil {
                    Color.clear
                        .aspectRatio(4 / 3, contentMode: .fit)
                        .overlay {
                            if let preview {
                                Image(uiImage: preview)
                                    .resizable()
                                    .scaledToFill()
                                    .transition(.opacity)
                            }
                        }
                        .clipped()
                        .background(p.sunk)
                } else {
                    Color.clear
                        .aspectRatio(2.4, contentMode: .fit)
                        .overlay {
                            T(typing ? "Type it in" : "Describe it", .title, color: p.accent)
                        }
                        .background(p.accentSoft)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))

            NIconButton(icon: .close, label: "Cancel", dark: hasPhoto) {
                if !saving {
                    router.back()
                }
            }
            .padding(space(3))
            .accessibilityIdentifier("meal-cancel")
        }
    }

    @ViewBuilder
    private func phaseContent(scroll _: ScrollViewProxy) -> some View
    {
        // Only not-food, failure and the draft fade in (RN's entering FadeIn);
        // whatever they replace goes at once.
        switch phase {
        case .reading(let step):
            MealReadingSkeleton(step: step)
                .transition(.identity)
        case .describe:
            describeBlock
                .transition(.identity)
        case .notFood:
            notFoodBlock
                .transition(.asymmetric(insertion: .opacity, removal: .identity))
        case .failed(let message):
            failedBlock(message: message)
                .transition(.asymmetric(insertion: .opacity, removal: .identity))
        case .draft(let draft):
            draftBlock(draft: draft)
                .id("meal-draft")
                .transition(.asymmetric(insertion: .opacity, removal: .identity))
        }
    }

    /// Which phase is showing, ignoring its payload: a new draft over an old one doesn't re-fade.
    private var phaseKind: Int {
        switch phase {
        case .describe:
            return 0
        case .reading:
            return 1
        case .draft:
            return 2
        case .notFood:
            return 3
        case .failed:
            return 4
        }
    }

    /// Reanimated's FadeIn is 300 ms (the draft's 220 ms) and is skipped under Reduce Motion.
    private var phaseAnimation: Animation? {
        if reduceMotion {
            return nil
        }
        switch phase {
        case .draft:
            return .easeInOut(duration: 0.22)
        case .notFood, .failed:
            return .easeInOut(duration: 0.3)
        case .describe, .reading:
            return nil
        }
    }

    private var describeBlock: some View
    {
        VStack(alignment: .leading, spacing: space(4)) {
            TextField("", text: $note, prompt: notePrompt("What did you eat? e.g. two slices of toast with butter and a flat white"),
                      axis: .vertical)
                .lineLimit(1...8)
                .focused($noteFocused)
                .modifier(MealNoteStyle())
                .accessibilityIdentifier("meal-note")
            NButton("Estimate", disabled: note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) {
                Task { await estimateFromNote() }
            }
            .accessibilityIdentifier("meal-describe-go")
            NButton("Type the number instead", kind: .ghost, fit: true) {
                fromDescribe = false
                typing = true
                phase = .draft(typedDraft())
            }
        }
        .padding(.top, space(6))
        .onAppear {
            noteFocused = true
        }
    }

    private var notFoodBlock: some View
    {
        VStack(alignment: .leading, spacing: space(2)) {
            T(hasPhoto ? "No food in that one" : "No food in that", .title)
            T(hasPhoto
              ? "Try again with the plate in frame, or type the number."
              : "Say what you ate, or type the number.",
              .body, muted: true)
            VStack(spacing: space(3)) {
                if hasPhoto {
                    NButton("Retake", icon: .camera) {
                        router.replace(.snap(.meal))
                    }
                } else {
                    NButton("Change description") {
                        phase = .describe
                    }
                    .accessibilityIdentifier("meal-redescribe")
                }
                NButton("Type it instead", kind: .ghost, fit: true) {
                    typing = true
                    phase = .draft(typedDraft())
                }
            }
            .padding(.top, space(4))
        }
        .padding(.top, space(6))
    }

    private func failedBlock(message: String) -> some View
    {
        VStack(alignment: .leading, spacing: space(2)) {
            T("Couldn’t read it", .title)
            T(message, .body, muted: true)
            VStack(spacing: space(3)) {
                NButton("Try again") { retryAnalyze() }
                    .accessibilityIdentifier("meal-retry")
                NButton("Type it instead", kind: .ghost, fit: true) {
                    typing = true
                    phase = .draft(typedDraft())
                }
            }
            .padding(.top, space(4))
        }
        .padding(.top, space(6))
    }

    private func draftBlock(draft: MealDraft) -> some View
    {
        let kcal = computedKcal(draft: draft)
        let override = kcalOverride

        return VStack(alignment: .leading, spacing: 0) {
            if hasPhoto || fromDescribe {
                T(draft.title, .title)
                    .accessibilityIdentifier("meal-title")
            }
            HStack(alignment: .lastTextBaseline, spacing: space(2)) {
                T(Fmt.int(kcal), .display, numeric: true)
                    .accessibilityIdentifier("meal-kcal")
                T("kcal", .label, muted: true)
                    .padding(.bottom, space(2))
            }
            .padding(.top, space(1))

            if hasPhoto, uploadInput != nil, !typing, !showDetails, !locked, !saving {
                PressScale {
                    showDetails = true
                } label: {
                    T("Add details", .label, color: p.accent)
                        .frame(minHeight: 44, alignment: .leading)
                }
                .padding(.top, space(2))
                .accessibilityLabel("Add details")
                .accessibilityIdentifier("meal-add-details")
            }

            if hasPhoto, uploadInput != nil, showDetails, !locked {
                VStack(alignment: .leading, spacing: space(3)) {
                    TextField("", text: $note, prompt: notePrompt("e.g. cooked in butter, ate about half"),
                              axis: .vertical)
                        .lineLimit(1...8)
                        .focused($noteFocused)
                        .disabled(reEstimating || saving)
                        .modifier(MealNoteStyle())
                        .accessibilityIdentifier("meal-note")
                    if let reEstimateError {
                        T(reEstimateError, .label, color: p.danger)
                    }
                    NButton("Update estimate", loading: reEstimating,
                            disabled: reEstimating || saving || note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) {
                        Task { await updateEstimate(draft: draft) }
                    }
                    .accessibilityIdentifier("meal-note-go")
                }
                .padding(.top, space(3))
                .id("meal-details")
            }

            if fromDescribe, !typing, !locked, !saving {
                NButton("Change description", kind: .ghost, fit: true) {
                    phase = .describe
                }
                .padding(.top, space(3))
            }

            if !draft.items.isEmpty, override == nil {
                T(draft.items.map { "\($0.name) \($0.kcal)" }.joined(separator: "  ·  "), .small, muted: true)
            }

            if locked {
                T("Not sure that went through. Trying again sends the same meal, so it can’t log twice.", .small, muted: true)
                    .padding(.top, space(4))
            }

            if override == nil, !typing {
                ForEach(Array(draft.questions.enumerated()), id: \.element.id) { qi, question in
                    VStack(alignment: .leading, spacing: 0) {
                        T(question.text, .label)
                        FlowChips {
                            ForEach(Array(question.options.enumerated()), id: \.offset) { oi, option in
                                NChip(label: option.label,
                                      selected: (choices[safe: qi] ?? question.defaultIndex) == oi,
                                      disabled: locked || saving || reEstimating) {
                                    var copy = draft.questions.indices.map { i in
                                        choices[safe: i] ?? draft.questions[i].defaultIndex
                                    }
                                    copy[qi] = oi
                                    choices = copy
                                }
                                .accessibilityIdentifier("q\(qi)-o\(oi)")
                            }
                        }
                        .padding(.top, space(3))
                    }
                    .padding(.top, space(6))
                }
            }

            if typing {
                VStack(alignment: .leading, spacing: space(2)) {
                    T("How many calories?", .label)
                    TextField("", text: $typed, prompt: kcalPrompt(draft.estimateKcal))
                        .keyboardType(.numberPad)
                        .focused($kcalFocused)
                        .disabled(locked || saving)
                        .onChange(of: typed) { _, text in
                            typed = String(text.filter(\.isNumber).prefix(5))
                        }
                        .modifier(MealKcalStyle())
                        .accessibilityIdentifier("meal-typed")
                        .id("meal-typed-field")
                    if hasPhoto, uploadInput != nil, !locked {
                        NButton("Use the estimate", kind: .ghost, fit: true) {
                            typing = false
                            typed = ""
                        }
                    }
                }
                .padding(.top, space(6))
            } else if !locked {
                NButton("Type my own number", kind: .ghost, fit: true) {
                    typing = true
                }
                .padding(.top, space(4))
            }
        }
        .padding(.top, space(5))
    }

    private var logFooter: some View
    {
        let draft = currentDraft
        let kcal = draft.map { computedKcal(draft: $0) } ?? 0
        let canLog = draft != nil && !(typing && kcalOverride == nil) && kcal <= 10_000 && !reEstimating

        return VStack(spacing: space(3)) {
            if let saveProblem {
                T(saveProblem, .label, color: p.danger)
            }
            NButton(saveProblem != nil ? "Try again" : "Log it", icon: .check,
                    loading: saving, disabled: !canLog) {
                Task { await log() }
            }
            .accessibilityIdentifier("meal-log")
        }
        .padding(.horizontal, space(5))
        .padding(.top, space(2))
        .padding(.bottom, space(4))
        .background(p.ground)
    }

    // MARK: - derived

    private var currentDraft: MealDraft? {
        if case .draft(let d) = phase { return d }
        return nil
    }

    private var kcalOverride: Int? {
        let trimmed = typed.trimmingCharacters(in: .whitespacesAndNewlines)
        guard typing, !trimmed.isEmpty, let n = Int(trimmed) else {
            return nil
        }
        return n
    }

    private func computedKcal(draft: MealDraft) -> Int
    {
        if let override = kcalOverride {
            return override
        }
        let delta = draft.questions.enumerated().reduce(0) { sum, pair in
            let (i, q) = pair
            let idx = choices[safe: i] ?? q.defaultIndex
            let option = q.options[safe: idx]
            return sum + (option?.kcalDelta ?? 0)
        }
        return max(0, draft.estimateKcal + delta)
    }

    private func notePrompt(_ text: String) -> Text
    {
        Text(text).foregroundStyle(p.inkMuted)
    }

    private func kcalPrompt(_ estimate: Int) -> Text
    {
        let hint = estimate > 0 ? String(estimate) : "e.g. 450"
        return Text(hint).foregroundStyle(p.inkMuted)
    }

    // MARK: - analyze

    private func applyDraft(_ draft: MealDraft, described: Bool)
    {
        fromDescribe = described
        choices = draft.questions.map(\.defaultIndex)
        phase = .draft(draft)
    }

    private func failAnalyze(_ failure: ApiFailure)
    {
        if failure.isUnauthorized {
            router.toSignIn()
            return
        }
        phase = .failed(message: failure.message)
    }

    private func failAnalyzeLocal(_ error: Error)
    {
        let message = (error as? LocalizedError)?.errorDescription ?? "Couldn’t read that photo."
        phase = .failed(message: message)
    }

    private func finishAnalyze(_ req: AnalyzeMealRequest) async
    {
        lastAnalyze = req
        let mine = estimateSeq + 1
        estimateSeq = mine
        do {
            let draft = try await API.analyzeMeal(req)
            guard mine == estimateSeq else {
                return
            }
            if !draft.isFood {
                phase = .notFood
                return
            }
            let described = !hasPhoto && req.photo == nil
            applyDraft(draft, described: described)
        } catch let failure as ApiFailure {
            guard mine == estimateSeq else {
                return
            }
            failAnalyze(failure)
        }
    }

    private func analyzePhotoIfNeeded() async
    {
        guard case .photo(let url) = source else {
            return
        }
        if AiConsent.value != true {
            phase = .draft(typedDraft())
            typing = true
            return
        }
        do {
            // The original came from the camera or library; make the 768 px
            // upload copy here, under "Getting the photo ready…".
            let input: PhotoInput
            if let ready = uploadInput {
                input = ready
            } else {
                let prepared = try await Photos.prepare(contentsOf: url)
                guard !Task.isCancelled else {
                    return
                }
                uploadURL = prepared.file
                uploadInput = prepared.input
                input = prepared.input
            }
            phase = .reading(step: .looking)
            lastAnalyze = AnalyzeMealRequest(photo: input, note: nil)
            let draft = try await API.analyzeMeal(AnalyzeMealRequest(photo: input, note: nil))
            guard !Task.isCancelled else {
                return
            }
            if !draft.isFood {
                phase = .notFood
                return
            }
            choices = draft.questions.map(\.defaultIndex)
            phase = .draft(draft)
        } catch let failure as ApiFailure {
            guard !Task.isCancelled else {
                return
            }
            failAnalyze(failure)
        } catch {
            guard !Task.isCancelled else {
                return
            }
            failAnalyzeLocal(error)
        }
    }

    private func estimateFromNote() async
    {
        let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            return
        }
        if AiConsent.value != true {
            phase = .draft(typedDraft())
            typing = true
            return
        }
        phase = .reading(step: .looking)
        await finishAnalyze(AnalyzeMealRequest(photo: nil, note: trimmed))
    }

    private func updateEstimate(draft: MealDraft) async
    {
        guard let input = uploadInput, case .draft = phase else {
            return
        }
        let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, !locked, !saving, !reEstimateBusy else {
            return
        }
        let req = AnalyzeMealRequest(photo: input, note: trimmed)
        lastAnalyze = req
        reEstimateBusy = true
        let mine = estimateSeq + 1
        estimateSeq = mine
        reEstimating = true
        reEstimateError = nil
        defer {
            reEstimateBusy = false
            reEstimating = false
        }
        do {
            let next = try await API.analyzeMeal(req)
            guard mine == estimateSeq else {
                return
            }
            if !next.isFood {
                reEstimateError = "That doesn’t sound like food. Try different details."
                return
            }
            applyDraft(next, described: false)
            reEstimateError = nil
        } catch let failure as ApiFailure {
            if failure.isUnauthorized {
                router.toSignIn()
                return
            }
            if mine == estimateSeq {
                reEstimateError = failure.message
            }
        }
    }

    private func retryAnalyze()
    {
        if let req = lastAnalyze, req.photo != nil {
            phase = .reading(step: .preparing)
            analyzeAttempt += 1
            return
        }
        if let req = lastAnalyze {
            phase = .reading(step: .looking)
            Task { await finishAnalyze(req) }
            return
        }
        if hasPhoto {
            phase = .reading(step: .preparing)
            analyzeAttempt += 1
        }
    }

    // MARK: - log

    private func log() async
    {
        guard let draft = currentDraft, !inFlight else {
            return
        }
        let kcal = computedKcal(draft: draft)
        let canLog = !(typing && kcalOverride == nil) && kcal <= 10_000 && !reEstimating
        guard canLog else {
            return
        }
        inFlight = true
        defer { inFlight = false }
        await logOnce(draft: draft)
    }

    private func logOnce(draft: MealDraft) async
    {
        saving = true
        saveProblem = nil
        let req = pending ?? LogMealRequest(
            draft: draft,
            choices: draft.questions.enumerated().map { i, q in
                choices[safe: i] ?? q.defaultIndex
            },
            kcalOverride: kcalOverride,
            occurredAt: API.nowWithOffset(),
            clientRequestId: API.requestId()
        )
        pending = req
        do {
            let response = try await API.logMeal(req)
            if let kept = uploadURL {
                Photos.keepMealPhoto(mealId: response.meal.id, from: kept)
                store.photoFiled()
            }
            pending = nil
            store.celebrate(response.reward, meal: response.meal)
            Task { try? await store.refreshToday() }
            if alive {
                router.back()
            }
        } catch let failure as ApiFailure {
            if failure.isUnauthorized {
                router.toSignIn()
                return
            }
            if failure.rejectedForSure {
                pending = nil
                locked = false
            } else {
                locked = true
            }
            saveProblem = failure.message
            saving = false
        }
    }

    private func backgroundResendIfNeeded()
    {
        guard let req = pending else {
            return
        }
        let keptURL = uploadURL
        let session = store.epoch
        Task {
            do {
                let response = try await API.logMeal(req)
                // Signed out (or in as someone else) meanwhile: not theirs to see.
                guard store.sameSession(session) else {
                    return
                }
                if let keptURL {
                    Photos.keepMealPhoto(mealId: response.meal.id, from: keptURL)
                    store.photoFiled()
                }
                store.celebrate(response.reward, meal: response.meal)
            } catch {
                // Same as RN: best-effort background finish.
            }
        }
    }
}

/// What you type when the photo couldn't be read: a draft with no questions.
private func typedDraft() -> MealDraft
{
    MealDraft(isFood: true, title: "Meal", estimateKcal: 0, items: [], questions: [])
}

/**
 * While the photo is read: the real step in words, over a skeleton shaped
 * like the answer (title, number, two rows of choices), so the draft lands
 * where your eye already is instead of jumping in.
 */
private struct MealReadingSkeleton: View
{
    @Environment(\.palette) private var p
    let step: MealView.ReadingStep

    @State private var glowHigh = false

    private var label: String {
        step == .preparing ? "Getting the photo ready…" : "Looking at your plate…"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            T(label, .label, muted: true)
            VStack(alignment: .leading, spacing: 0) {
                RoundedRectangle(cornerRadius: Radius.row)
                    .fill(p.sunk)
                    .frame(width: 160, height: 22)
                RoundedRectangle(cornerRadius: Radius.row)
                    .fill(p.sunk)
                    .frame(width: 110, height: 56)
                    .padding(.top, space(3))
                ForEach(0..<2, id: \.self) { _ in
                    HStack(spacing: space(2)) {
                        bone(96)
                        bone(72)
                        bone(112)
                    }
                    .padding(.top, space(6))
                }
            }
            .opacity(glowHigh ? 1 : 0.5)
            .padding(.top, space(4))
            .onAppear {
                withAnimation(.easeInOut(duration: 0.65).repeatForever(autoreverses: true)) {
                    glowHigh = true
                }
            }
        }
        .padding(.top, space(5))
        .accessibilityElement(children: .combine)
        .accessibilityLabel(label)
        // RN marks this a polite live region: say the new step when it changes.
        .onChange(of: step) { _, _ in
            AccessibilityNotification.Announcement(label).post()
        }
    }

    private func bone(_ width: CGFloat) -> some View
    {
        RoundedRectangle(cornerRadius: Radius.chip, style: .continuous)
            .fill(p.sunk)
            .frame(width: width, height: 44)
    }
}

private struct MealNoteStyle: ViewModifier
{
    @Environment(\.palette) private var p

    func body(content: Content) -> some View
    {
        content
            .font(.nunito(17))
            .foregroundStyle(p.ink)
            .tint(p.accent)
            .padding(space(4))
            .frame(minHeight: 96, alignment: .topLeading)
            .background(p.sunk, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
    }
}

private struct MealKcalStyle: ViewModifier
{
    @Environment(\.palette) private var p

    func body(content: Content) -> some View
    {
        content
            .font(.fredoka(28))
            .foregroundStyle(p.ink)
            .tint(p.accent)
            .padding(.horizontal, space(4))
            .frame(minHeight: 60)
            .background(p.sunk, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
    }
}

/// Chip row that wraps like RN's flexWrap layout.
private struct FlowChips<Content: View>: View
{
    let spacing: CGFloat = space(2)
    @ViewBuilder var content: Content

    var body: some View {
        _FlowChipsLayout(spacing: spacing) {
            content
        }
    }
}

private struct _FlowChipsLayout: Layout
{
    let spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize
    {
        let width = proposal.width ?? 0
        var x: CGFloat = 0
        var y: CGFloat = 0
        var rowHeight: CGFloat = 0
        for sub in subviews {
            let size = sub.sizeThatFits(.unspecified)
            if x > 0, x + size.width > width {
                x = 0
                y += rowHeight + spacing
                rowHeight = 0
            }
            rowHeight = max(rowHeight, size.height)
            x += size.width + spacing
        }
        return CGSize(width: width, height: y + rowHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ())
    {
        var x = bounds.minX
        var y = bounds.minY
        var rowHeight: CGFloat = 0
        for sub in subviews {
            let size = sub.sizeThatFits(.unspecified)
            if x > bounds.minX, x + size.width > bounds.maxX {
                x = bounds.minX
                y += rowHeight + spacing
                rowHeight = 0
            }
            sub.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            rowHeight = max(rowHeight, size.height)
            x += size.width + spacing
        }
    }
}

private extension Array
{
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}
