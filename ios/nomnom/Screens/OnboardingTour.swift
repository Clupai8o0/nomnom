import AVFoundation
import SwiftUI

/// The picture tour before the questions: five riso prints that come alive once
/// each. Swipe or tap Next; Skip goes straight to the questions.
struct OnboardingTour: View
{
    @Environment(\.palette) private var p
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let onDone: () -> Void

    @State private var index = 0
    @State private var oilIndex = 0
    @State private var pour = 0
    @State private var oilShown = 640
    @State private var oilCountTask: Task<Void, Never>?
    @State private var stages: [OnboardingTourStage] =
        Array(repeating: OnboardingTourStage(), count: OnboardingTourSlide.all.count)
    @State private var copyRevealed: [Bool] =
        Array(repeating: false, count: OnboardingTourSlide.all.count)
    /// Animated blob scale and centre Y (points from top of the card stack).
    @State private var blobSize: CGFloat = 0
    @State private var blobCenterY: CGFloat = 0
    /// The blob behind the print turns slowly back and forth, 8° over 3.5 s.
    @State private var turned = false

    private let blobBase: CGFloat = 330
    private let blobEase = Animation.timingCurve(0.32, 0.72, 0, 1, duration: 0.7)

    var body: some View {
        GeometryReader { geo in
            VStack(spacing: 0) {
                topBar
                ZStack {
                    // Gated on the size, not this slide's stage: a slide reached
                    // by Continue is measured a frame late, and dropping the blob
                    // for that frame would restart its morph and stop its turn.
                    if blobSize > 0 {
                        tourBlob(size: blobSize, slideIndex: index, centerY: blobCenterY, fullWidth: geo.size.width)
                    }
                    TabView(selection: $index) {
                        ForEach(Array(OnboardingTourSlide.all.enumerated()), id: \.offset) { i, slide in
                            slidePage(slide, index: i, width: geo.size.width)
                                .tag(i)
                        }
                    }
                    .tabViewStyle(.page(indexDisplayMode: .never))
                }
                footer
            }
            .padding(.top, geo.safeAreaInsets.top)
            .background(p.ground)
            .onChange(of: index) { _, i in
                revealCopyIfNeeded(i)
                syncBlobForIndex(i)
            }
            .onAppear {
                revealCopyIfNeeded(index)
                syncBlobForIndex(index)
            }
        }
        .background(p.ground.ignoresSafeArea())
        .onDisappear {
            oilCountTask?.cancel()
        }
    }

    private var topBar: some View
    {
        HStack {
            Group {
                NIconButton(icon: .back, label: "Back") { go(index - 1) }
                    .opacity(index == 0 ? 0 : 1)
                    .disabled(index == 0)
                    .accessibilityIdentifier("tour-back")
            }
            .frame(width: 44, alignment: .leading)
            Spacer(minLength: 0)
            OnboardingDots(count: OnboardingTourSlide.all.count, index: index,
                           testID: "tour-dots",
                           accessibilityLabel: "Picture \(index + 1) of \(OnboardingTourSlide.all.count)")
            Spacer(minLength: 0)
            Group {
                PressScale(action: onDone) {
                    T("Skip", .label, muted: true)
                        .frame(minWidth: 44, minHeight: 44)
                }
                .accessibilityLabel("Skip the pictures")
                .accessibilityIdentifier("tour-skip")
            }
            .frame(width: 44, alignment: .trailing)
        }
        .padding(.horizontal, space(4))
        .frame(height: 56)
    }

    private func slidePage(_ slide: OnboardingTourSlide, index i: Int, width: CGFloat) -> some View
    {
        let stage = stages[i]
        let cardW = cardWidth(stage: stage)
        return VStack(spacing: 0) {
            // The stage takes only the space the copy leaves (Expo's flex: 1);
            // the card sits in an overlay so it can't hold the stage open and
            // push the copy under the footer. The card is sized from the stage.
            Color.clear
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .overlay {
                    if cardW > 0 {
                        OnboardingPrintCard(
                            slide: slide,
                            active: index == i,
                            width: cardW,
                            replayPour: slide.key == "ask" ? pour : nil
                        )
                        .accessibilityIdentifier("tour-card-\(slide.key)")
                    }
                }
                .padding(.vertical, space(4))
            .background(
                GeometryReader { proxy in
                    Color.clear.preference(
                        key: OnboardingStagePrefKey.self,
                        value: [i: OnboardingTourStage(frame: proxy.frame(in: .named("tourSlide")))]
                    )
                }
            )
            tourCopy(slide, index: i, active: index == i)
                .frame(minHeight: 150)
                .padding(.top, space(4))
        }
        .padding(.horizontal, space(7))
        .frame(width: width)
        .coordinateSpace(name: "tourSlide")
        .onPreferenceChange(OnboardingStagePrefKey.self) { dict in
            guard let next = dict[i] else {
                return
            }
            if stages[i] != next {
                stages[i] = next
                if i == index {
                    syncBlob(size: blobTargetSize(stage: next), centerY: blobTargetCenterY(stage: next))
                }
            }
        }
    }

    private func syncBlobForIndex(_ i: Int)
    {
        let st = stages[i]
        guard st.width > 0 else {
            return
        }
        syncBlob(size: blobTargetSize(stage: st), centerY: blobTargetCenterY(stage: st))
    }

    @ViewBuilder
    private func tourCopy(_ slide: OnboardingTourSlide, index i: Int, active: Bool) -> some View
    {
        let revealed = reduceMotion || copyRevealed[i]
        VStack(spacing: space(2.5)) {
            Text(slide.title)
                .font(.fredoka(32))
                .tracking(-0.3)
                .multilineTextAlignment(.center)
                .foregroundStyle(p.ink)
            Text(slide.body)
                .type(.body)
                .multilineTextAlignment(.center)
                .foregroundStyle(p.inkMuted)
                .frame(maxWidth: 300)
            if slide.key == "ask" {
                VStack(spacing: space(2.5)) {
                    (Text("Any oil or butter? · ")
                        .font(.nunito(12, weight: .bold))
                        .foregroundStyle(p.inkMuted)
                     + Text(Fmt.int(oilShown))
                        .font(.fredoka(17))
                        .foregroundStyle(p.ink)
                     + Text(" kcal")
                        .font(.nunito(12, weight: .bold))
                        .foregroundStyle(p.inkMuted))
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    OnboardingTileRow {
                        ForEach(Array(TourData.oil.enumerated()), id: \.offset) { k, o in
                            OnboardingTile(label: o.label, selected: oilIndex == k,
                                           action: { pickOil(k) }, testID: "tour-oil-\(k)")
                        }
                    }
                }
                .frame(maxWidth: .infinity)
                .padding(.top, space(4))
            }
        }
        .opacity(revealed ? 1 : 0)
        .offset(y: revealed ? 0 : 14)
        .animation(reduceMotion ? nil : .timingCurve(0.23, 1, 0.32, 1, duration: 0.56), value: revealed)
        .onChange(of: oilIndex) { _, k in
            animateOilKcal(TourData.oil[k].kcal)
        }
    }

    private func revealCopyIfNeeded(_ i: Int)
    {
        guard i >= 0, i < copyRevealed.count, !copyRevealed[i] else {
            return
        }
        if reduceMotion {
            copyRevealed[i] = true
            return
        }
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(180))
            copyRevealed[i] = true
        }
    }

    private var footer: some View
    {
        NButton(index == 0 ? "Let’s go" : "Next") {
            if index == OnboardingTourSlide.all.count - 1 {
                onDone()
            } else {
                go(index + 1)
            }
        }
        .accessibilityIdentifier("tour-next")
        .padding(.horizontal, space(6))
        .padding(.top, space(3))
        .padding(.bottom, space(8))
    }

    private func go(_ i: Int)
    {
        let next = min(max(0, i), OnboardingTourSlide.all.count - 1)
        withAnimation(reduceMotion ? nil : .default) {
            index = next
        }
    }

    private func pickOil(_ i: Int)
    {
        oilIndex = i
        if i > 0 {
            pour += 1
        }
    }

    private func animateOilKcal(_ target: Int)
    {
        oilCountTask?.cancel()
        if reduceMotion {
            oilShown = target
            return
        }
        let start = oilShown
        let t0 = Date()
        oilCountTask = Task { @MainActor in
            while !Task.isCancelled {
                let t = min(1, Date().timeIntervalSince(t0) / 0.52)
                let eased = 1 - pow(1 - t, 4)
                oilShown = Int((Double(start) + Double(target - start) * eased).rounded())
                if t >= 1 {
                    oilShown = target
                    break
                }
                try? await Task.sleep(for: .milliseconds(16))
            }
        }
    }

    private func cardWidth(stage: OnboardingTourStage) -> CGFloat
    {
        guard stage.width > 0 else {
            return 0
        }
        return min(290, stage.width * 0.78, stage.height * 0.88 * 0.8)
    }

    private func blobTargetSize(stage: OnboardingTourStage) -> CGFloat
    {
        guard stage.width > 0 else {
            return 0
        }
        return min(blobBase, stage.width * 0.95, stage.height * 0.95)
    }

    private func blobTargetCenterY(stage: OnboardingTourStage) -> CGFloat
    {
        stage.originY + stage.height / 2
    }

    private func syncBlob(size: CGFloat, centerY: CGFloat)
    {
        guard size > 0 else {
            return
        }
        if blobSize == 0 || reduceMotion {
            blobSize = size
            blobCenterY = centerY
            return
        }
        withAnimation(blobEase) {
            blobSize = size
            blobCenterY = centerY
        }
    }

    @ViewBuilder
    private func tourBlob(size: CGFloat, slideIndex: Int, centerY: CGFloat, fullWidth: CGFloat) -> some View
    {
        let corners = TourData.blobs[slideIndex % TourData.blobs.count]
        let tone = slideIndex % 2 == 0 ? p.accentSoft : p.goldSoft
        UnevenRoundedRectangle(
            topLeadingRadius: corners[0] * blobBase,
            bottomLeadingRadius: corners[3] * blobBase,
            bottomTrailingRadius: corners[2] * blobBase,
            topTrailingRadius: corners[1] * blobBase
        )
        .fill(tone)
        .frame(width: blobBase, height: blobBase)
        .scaleEffect(size / blobBase)
        .rotationEffect(.degrees(reduceMotion || !turned ? 0 : 8))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        // scaleEffect keeps the 330 pt frame, centred on its own middle, so
        // move that middle (not the scaled top) to centerY, as Expo does.
        .offset(x: 0, y: centerY - blobBase / 2)
        // Corners and tone morph with the same 700 ms ease as the size.
        .animation(reduceMotion ? nil : blobEase, value: slideIndex)
        .allowsHitTesting(false)
        .onAppear {
            if !reduceMotion {
                withAnimation(.easeInOut(duration: 3.5).repeatForever(autoreverses: true)) {
                    turned = true
                }
            }
        }
    }
}

private struct OnboardingTourStage: Equatable
{
    var width: CGFloat = 0
    var height: CGFloat = 0
    var originY: CGFloat = 0

    init()
    {
    }

    init(frame: CGRect)
    {
        width = frame.width
        height = frame.height
        originY = frame.minY
    }
}

private struct OnboardingStagePrefKey: PreferenceKey
{
    static var defaultValue: [Int: OnboardingTourStage] { [:] }
    static func reduce(value: inout [Int: OnboardingTourStage], nextValue: () -> [Int: OnboardingTourStage])
    {
        value.merge(nextValue()) { _, new in new }
    }
}

private enum TourData
{
    static let oil: [(label: String, kcal: Int)] = [
        ("None", 640),
        ("A little", 680),
        ("Lots", 760),
    ]

    static let blobs: [[CGFloat]] = [
        [0.46, 0.54, 0.52, 0.48],
        [0.38, 0.62, 0.44, 0.56],
        [0.6, 0.4, 0.55, 0.45],
        [0.5, 0.42, 0.58, 0.48],
        [0.44, 0.56, 0.6, 0.4],
    ]
}

struct OnboardingTourSlide: Identifiable
{
    let key: String
    let videoName: String
    let posterName: String
    let tilt: Double
    let title: String
    let body: String
    var label: OnboardingPrintLabel?

    var id: String { key }

    static let all: [OnboardingTourSlide] = [
        OnboardingTourSlide(key: "bowl", videoName: "bowl", posterName: "bowl", tilt: -2,
                            title: "Snap it. That’s the log.",
                            body: "nomnom counts calories from a photo of your plate."),
        OnboardingTourSlide(key: "snap", videoName: "snap", posterName: "snap", tilt: 2,
                            title: "Photo in, calories out",
                            body: "Claude reads the plate in a few seconds.",
                            label: OnboardingPrintLabel(atMs: 1500, title: "Noodle bowl", value: 640, unit: "kcal")),
        OnboardingTourSlide(key: "ask", videoName: "ask", posterName: "ask", tilt: -1.5,
                            title: "A tap, not a form",
                            body: "If something’s hidden, it asks."),
        OnboardingTourSlide(key: "weigh", videoName: "weigh", posterName: "weigh", tilt: 2,
                            title: "Step on, snap, save",
                            body: "Each morning, photo the scale. It reads the number for you.",
                            label: OnboardingPrintLabel(atMs: 2300, title: "Read from photo", value: 78.3,
                                                        decimals: 1, unit: "kg")),
        OnboardingTourSlide(key: "stack", videoName: "stack", posterName: "stack", tilt: -2,
                            title: "Logging keeps the streak",
                            body: "Big day? Still counts. The streak only asks that you logged it."),
    ]
}

struct OnboardingPrintLabel
{
    let atMs: Int
    let title: String
    let value: Double
    var decimals = 0
    let unit: String
}

// MARK: - Print card

/// Riso print card: muted clip plays once when the slide is active.
struct OnboardingPrintCard: View
{
    @Environment(\.palette) private var p
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let slide: OnboardingTourSlide
    let active: Bool
    let width: CGFloat
    var replayPour: Int?

    @State private var playToken = 0
    @State private var labelText = ""
    @State private var labelVisible = false
    @State private var cardOpacity: CGFloat = 0
    @State private var cardY: CGFloat = 36
    @State private var dealRotate: CGFloat = 6
    @State private var cardScale: CGFloat = 0.92
    @State private var floatY: CGFloat = 0
    @State private var alive = false
    @State private var playDelayTask: Task<Void, Never>?
    @State private var labelScheduleTask: Task<Void, Never>?
    @State private var floatDelayTask: Task<Void, Never>?
    @State private var labelCountTask: Task<Void, Never>?

    private let paper = Color(hex: 0xF9F5EB)
    private var height: CGFloat { width * 1.25 }
    private let dealSpring = Animation.interpolatingSpring(mass: 4, stiffness: 140, damping: 13)
    private let labelSpring = Animation.interpolatingSpring(mass: 4, stiffness: 200, damping: 16)

    var body: some View {
        ZStack(alignment: .bottomTrailing) {
            Button {
                replay()
            } label: {
                ZStack {
                    RoundedRectangle(cornerRadius: 26, style: .continuous)
                        .fill(paper)
                    poster
                    if active, !reduceMotion {
                        OnboardingPrintClip(videoName: slide.videoName, playToken: playToken)
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
            }
            .buttonStyle(PrintPressStyle())
            .frame(width: width, height: height)
            .lift(p, 2)
            .opacity(cardOpacity)
            .scaleEffect(cardScale)
            .rotationEffect(.degrees(slide.tilt + dealRotate))
            .offset(y: cardY + floatY)
            .accessibilityLabel("Play the picture again")

            if let label = slide.label {
                VStack(alignment: .leading, spacing: 2) {
                    Text(label.title)
                        .font(.nunito(12, weight: .bold))
                        .foregroundStyle(p.inkMuted)
                    Text(labelText)
                        .font(.fredoka(24))
                        .monospacedDigit()
                        .foregroundStyle(p.accent)
                }
                .padding(.horizontal, 15)
                .padding(.top, 10)
                .padding(.bottom, 12)
                .background(p.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .lift(p, 1)
                .offset(x: 18, y: 22)
                .opacity(labelVisible ? 1 : 0)
                .offset(y: labelVisible ? 0 : 14)
                .scaleEffect(labelVisible ? 1 : 0.92)
                .rotationEffect(.degrees(-1.6 * slide.tilt))
                .allowsHitTesting(false)
            }
        }
        .frame(width: width, height: height)
        .onChange(of: active) { _, on in
            alive = on
            if on {
                startSequence(withDeal: true)
            } else {
                deactivate()
            }
        }
        .onChange(of: replayPour) { _, _ in
            if active {
                playToken += 1
            }
        }
        .onAppear {
            alive = active
            if active {
                startSequence(withDeal: true)
            }
        }
        .onDisappear {
            cancelOrchestration()
        }
    }

    @ViewBuilder
    private var poster: some View
    {
        if let img = OnboardingMedia.image(slide.posterName) {
            img
                .resizable()
                .scaledToFill()
                .frame(width: width, height: height)
                .clipped()
        }
    }

    private func cancelOrchestration()
    {
        playDelayTask?.cancel()
        labelScheduleTask?.cancel()
        floatDelayTask?.cancel()
        labelCountTask?.cancel()
        playDelayTask = nil
        labelScheduleTask = nil
        floatDelayTask = nil
        labelCountTask = nil
        cancelFloat()
    }

    private func startSequence(withDeal: Bool)
    {
        cancelOrchestration()
        labelVisible = false
        labelText = ""
        if withDeal {
            if reduceMotion {
                cardOpacity = 1
                cardY = 0
                dealRotate = 0
                cardScale = 1
            } else {
                cardOpacity = 0
                cardY = 36
                dealRotate = 6
                cardScale = 0.92
                withAnimation(dealSpring) {
                    cardOpacity = 1
                    cardY = 0
                    dealRotate = 0
                    cardScale = 1
                }
            }
        }
        playDelayTask = Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(260))
            guard alive, !Task.isCancelled else {
                return
            }
            playToken += 1
        }
        if let label = slide.label {
            if reduceMotion {
                labelText = formatLabel(label.value, decimals: label.decimals, unit: label.unit)
                labelVisible = true
            } else {
                labelScheduleTask = Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(label.atMs))
                    guard alive, !Task.isCancelled else {
                        return
                    }
                    labelText = formatLabel(0, decimals: label.decimals, unit: label.unit)
                    withAnimation(labelSpring) {
                        labelVisible = true
                    }
                    runLabelCount(label)
                }
            }
        }
        if !reduceMotion {
            floatDelayTask = Task { @MainActor in
                try? await Task.sleep(for: .milliseconds(4400))
                guard alive, !Task.isCancelled else {
                    return
                }
                startFloat()
            }
        }
    }

    private func replay()
    {
        guard alive else {
            return
        }
        labelVisible = false
        labelText = ""
        startSequence(withDeal: false)
    }

    private func deactivate()
    {
        cancelOrchestration()
        labelVisible = false
        labelText = ""
    }

    private func startFloat()
    {
        guard !reduceMotion else {
            return
        }
        withAnimation(.easeInOut(duration: 3).repeatForever(autoreverses: true)) {
            floatY = -5
        }
    }

    private func cancelFloat()
    {
        floatY = 0
    }

    private func runLabelCount(_ label: OnboardingPrintLabel)
    {
        labelCountTask?.cancel()
        let target = label.value
        let t0 = Date()
        labelCountTask = Task { @MainActor in
            while !Task.isCancelled, alive {
                let t = min(1, Date().timeIntervalSince(t0) / 0.9)
                let eased = 1 - pow(1 - t, 3)
                let current = target * eased
                labelText = formatLabel(current, decimals: label.decimals, unit: label.unit)
                if t >= 1 {
                    labelText = formatLabel(target, decimals: label.decimals, unit: label.unit)
                    break
                }
                try? await Task.sleep(for: .milliseconds(16))
            }
        }
    }

    private func formatLabel(_ value: Double, decimals: Int, unit: String) -> String
    {
        let rounded = (value * pow(10, Double(decimals))).rounded() / pow(10, Double(decimals))
        let formatter = NumberFormatter()
        formatter.locale = Locale(identifier: "en_US")
        formatter.minimumFractionDigits = decimals
        formatter.maximumFractionDigits = decimals
        let formatted = formatter.string(from: NSNumber(value: rounded)) ?? String(rounded)
        return "\(formatted) \(unit)"
    }
}

private struct PrintPressStyle: ButtonStyle
{
    func makeBody(configuration: Configuration) -> some View
    {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(configuration.isPressed
                       ? .easeInOut(duration: 0.09)
                       : PressScaleStyle.release,
                       value: configuration.isPressed)
    }
}

/// Only the active card holds a player. Replay seeks to zero and waits for ready before play.
struct OnboardingPrintClip: UIViewRepresentable
{
    let videoName: String
    let playToken: Int

    func makeUIView(context: Context) -> UIView
    {
        let view = PlayerHostView()
        view.configure(videoName: videoName)
        return view
    }

    func updateUIView(_ uiView: UIView, context: Context)
    {
        guard let host = uiView as? PlayerHostView else {
            return
        }
        host.play(token: playToken)
    }
}

private final class PlayerHostView: UIView
{
    private var player: AVPlayer?
    private var playerLayer: AVPlayerLayer?
    private var mountToken: Int?
    private var lastToken = -1
    private var statusObs: NSKeyValueObservation?

    func configure(videoName: String)
    {
        guard let url = OnboardingMedia.url(name: videoName, ext: "mp4") else {
            return
        }
        let item = AVPlayerItem(url: url)
        let pl = AVPlayer(playerItem: item)
        pl.isMuted = true
        player = pl
        let l = AVPlayerLayer(player: pl)
        l.videoGravity = .resizeAspectFill
        playerLayer = l
        layer.addSublayer(l)
    }

    override func layoutSubviews()
    {
        super.layoutSubviews()
        playerLayer?.frame = bounds
    }

    func play(token: Int)
    {
        // A new clip ignores the token it mounts with and waits for the bump.
        if mountToken == nil {
            mountToken = token
            lastToken = token
            return
        }
        guard token != lastToken, let player else {
            return
        }
        lastToken = token
        statusObs?.invalidate()
        playFromStart(player)
    }

    private func playFromStart(_ player: AVPlayer)
    {
        player.seek(to: .zero)
        guard let item = player.currentItem else {
            player.play()
            return
        }
        if item.status == .readyToPlay {
            player.play()
            return
        }
        statusObs = item.observe(\.status, options: [.new]) { [weak player] it, _ in
            DispatchQueue.main.async {
                if it.status == .readyToPlay {
                    player?.play()
                }
            }
        }
    }
}