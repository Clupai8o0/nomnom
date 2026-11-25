import SwiftUI
import UIKit

/// Scale photo in, kilos out. The reading lands in a big number you can nudge
/// by a tenth either way before saving; with no photo it starts from your
/// last weigh-in and you nudge from there.
struct WeighView: View
{
    @Environment(\.palette) private var p
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(Router.self) private var router
    @Environment(AppStore.self) private var store

    let photo: URL?

    private static let minKg = 20.0
    private static let maxKg = 400.0

    @State private var reading: Bool
    @State private var note: String?
    @State private var text: String
    @State private var saving = false
    @State private var problem: String?
    @State private var fromPhoto = false
    /// The weigh-in as first sent; resent unchanged until the server answers. See meal.tsx.
    @State private var pending: LogWeightRequest?
    @State private var locked = false
    @State private var alive = false
    /// Same, as state, so Save can wait for the reading unless you've typed.
    @State private var typed = false
    @State private var gates = WeighGates()
    /// The original scale photo, decoded once at screen size.
    @State private var preview: UIImage?
    /// The readout fades in on mount (Reanimated FadeIn, 300 ms).
    @State private var readoutShown = false

    init(photo: URL?)
    {
        self.photo = photo
        _reading = State(initialValue: photo != nil)
        _text = State(initialValue: "")
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            if photo != nil {
                photoBlock
            }
            Spacer(minLength: 0)
            readout
                .opacity(readoutShown ? 1 : 0)
            Spacer(minLength: 0)
            footer
        }
        .padding(.top, space(3))
        .padding(.bottom, space(4))
        .background(p.ground.ignoresSafeArea())
        .onAppear {
            alive = true
            if text.isEmpty, let kg = store.today?.weighIn?.kg {
                text = Self.formatKg(kg)
            }
            if reduceMotion {
                readoutShown = true
            } else {
                withAnimation(.easeInOut(duration: 0.3)) {
                    readoutShown = true
                }
            }
        }
        .onDisappear {
            alive = false
            router.holding = false
            if let req = pending {
                let session = store.epoch
                Task {
                    do {
                        let response = try await API.logWeight(req)
                        // Signed out (or in as someone else) meanwhile: not theirs to see.
                        if store.sameSession(session) {
                            store.celebrate(response.reward, weighIn: response.weighIn)
                        }
                    } catch {
                        // Best-effort; home refresh will reconcile.
                    }
                }
            }
        }
        .onChange(of: saving) { _, next in
            router.holding = next
        }
        .task(id: photo) {
            await readScale()
        }
        .task(id: photo) {
            guard let photo, preview == nil else {
                return
            }
            preview = await Photos.preview(contentsOf: photo, maxPixel: Photos.previewMaxPixel)
        }
    }

    private var header: some View
    {
        HStack {
            T("Weigh-in", .title)
            Spacer(minLength: 0)
            NIconButton(icon: .close, label: "Cancel") {
                if !saving {
                    router.back()
                }
            }
            .disabled(saving)
            .accessibilityIdentifier("weigh-cancel")
        }
        .padding(.horizontal, space(5))
    }

    private var photoBlock: some View
    {
        Group {
            if let preview {
                Image(uiImage: preview)
                    .resizable()
                    .scaledToFill()
            } else {
                Color.clear
            }
        }
        .frame(maxWidth: .infinity)
        .frame(height: 168)
        .background(p.sunk)
        .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
        .padding(.horizontal, space(5))
        .padding(.top, space(4))
    }

    private var readout: some View
    {
        VStack(spacing: 0) {
            HStack(alignment: .center, spacing: space(3)) {
                WeighStepper(icon: .minus, label: "Down a tenth", disabled: locked || saving) {
                    nudge(-0.1)
                }
                VStack(spacing: 0) {
                    TextField(
                        "",
                        text: kgBinding,
                        prompt: Text("—").foregroundStyle(p.inkMuted)
                    )
                    .keyboardType(.decimalPad)
                    .multilineTextAlignment(.center)
                    .font(.fredoka(72).monospacedDigit())
                    .tracking(-1.6)
                    .foregroundStyle(p.ink)
                    .tint(p.accent)
                    .frame(minWidth: 180)
                    .disabled(locked || saving)
                    .accessibilityIdentifier("weigh-kg")
                    T("kg", .label, muted: true)
                }
                .frame(maxWidth: .infinity)
                WeighStepper(icon: .plus, label: "Up a tenth", disabled: locked || saving) {
                    nudge(0.1)
                }
            }
            .padding(.horizontal, space(5))

            if reading {
                T("Reading the scale…", .small, muted: true).padding(.top, space(4))
            } else if let note {
                T(note, .small, muted: true).padding(.top, space(4))
            }
            if locked {
                T("Not sure that went through. Trying again sends the same number, so it can’t log twice.",
                  .small, muted: true)
                .multilineTextAlignment(.center)
                .padding(.top, space(4))
                .padding(.horizontal, space(5))
            }
        }
    }

    private var footer: some View
    {
        VStack(spacing: 0) {
            if let problem {
                T(problem, .label, color: p.danger).padding(.bottom, space(3))
            }
            NButton(locked ? "Try again" : "Save",
                    icon: .check,
                    loading: saving,
                    disabled: !valid || (reading && !typed)) {
                Task { await save() }
            }
            .accessibilityIdentifier("weigh-save")
        }
        .padding(.horizontal, space(5))
    }

    private var kgBinding: Binding<String>
    {
        Binding(
            get: { text },
            set: { value in
                gates.touched = true
                typed = true
                fromPhoto = false
                let filtered = value.filter { "0123456789.,".contains($0) }
                text = filtered.count > 5 ? String(filtered.prefix(5)) : filtered
            }
        )
    }

    private var kg: Double
    {
        Double(text.replacingOccurrences(of: ",", with: ".")) ?? .nan
    }

    private var valid: Bool
    {
        kg.isFinite && kg >= Self.minKg && kg <= Self.maxKg
    }

    private func nudge(_ by: Double)
    {
        let base = kg.isFinite ? kg : (store.today?.weighIn?.kg ?? 70)
        gates.touched = true
        typed = true
        text = Self.formatKg(Self.clampKg(base + by))
        fromPhoto = false
    }

    private func save() async
    {
        guard valid, !gates.inFlight else {
            return
        }
        gates.touched = true
        gates.inFlight = true
        defer { gates.inFlight = false }
        await saveOnce()
    }

    private func saveOnce() async
    {
        saving = true
        problem = nil
        let req = pending ?? LogWeightRequest(
            kg: Self.clampKg(kg),
            fromPhoto: fromPhoto,
            measuredAt: API.nowWithOffset(),
            clientRequestId: API.requestId()
        )
        pending = req
        do {
            let response = try await API.logWeight(req)
            pending = nil
            store.celebrate(response.reward, weighIn: response.weighIn)
            // Home refreshes in the background; Save doesn't wait for it.
            Task { _ = try? await store.refreshToday() }
            if alive {
                router.back()
            }
        } catch let error as ApiFailure {
            if error.isUnauthorized {
                router.toSignIn()
                return
            }
            if error.rejectedForSure {
                pending = nil
                locked = false
            } else {
                locked = true
            }
            problem = error.message
            saving = false
        }
    }

    private func readScale() async
    {
        if AiConsent.value != true {
            reading = false
            return
        }
        guard let photo else {
            return
        }
        reading = true
        defer {
            if alive {
                reading = false
            }
        }
        do {
            // A failed prepare lands in the catch below: type it in, like RN.
            let input = try await Photos.prepare(contentsOf: photo).input
            let result = try await API.readWeight(input)
            guard alive, !gates.touched else {
                return
            }
            if let raw = result.kg, raw >= Self.minKg, raw <= Self.maxKg {
                text = Self.formatKg(Self.clampKg(raw))
                fromPhoto = true
                if let shown = result.shownAs, shown.range(of: "kg", options: .caseInsensitive) == nil {
                    note = "Read \(shown)"
                } else {
                    note = nil
                }
            } else {
                note = "Couldn't read the display. Type it in."
            }
        } catch let error as ApiFailure {
            if error.isUnauthorized {
                router.toSignIn()
                return
            }
            if alive, !gates.touched {
                note = "Couldn't read the display. Type it in."
            }
        } catch {
            if alive, !gates.touched {
                note = "Couldn't read the display. Type it in."
            }
        }
    }

    private static func clampKg(_ kg: Double) -> Double
    {
        min(maxKg, max(minKg, (kg * 10).rounded() / 10))
    }

    private static func formatKg(_ kg: Double) -> String
    {
        String(format: "%.1f", kg)
    }
}

private final class WeighGates
{
    var inFlight = false
    /// Once you type or nudge, a late scale reading never overwrites you.
    var touched = false
}

private struct WeighStepper: View
{
    @Environment(\.palette) private var p
    let icon: Icon
    let label: String
    var disabled = false
    let action: () -> Void

    var body: some View {
        PressScale(action: action) {
            icon.image(26)
                .foregroundStyle(p.ink)
                .frame(width: 64, height: 64)
                .background(p.sunk, in: Circle())
        }
        .disabled(disabled)
        .accessibilityLabel(label)
    }
}
