import SafariServices
import StoreKit
import SwiftUI

/// nomnom Plus paywall. Prices come from the store; empty RevenueCat key shows Coming soon.
struct PlusView: View
{
    @Environment(\.palette) private var p
    @Environment(Router.self) private var router
    @Environment(AppStore.self) private var store

    @State private var offers: [PurchasesService.PlanOffer] = []
    @State private var selectedId: String?
    @State private var loading = false
    @State private var problem: String?
    @State private var success = false
    @State private var safari: URL?
    @State private var manageOpen = false
    private enum OfferState
    {
        case loading, loaded, failed
    }

    @State private var offerState: OfferState = .loading
    @State private var alive = false
    @State private var action: Task<Void, Never>?

    private var plusFeatures: [MeFeature]
    {
        store.me?.features.filter { $0.status == "plus" } ?? []
    }

    private var selected: PurchasesService.PlanOffer?
    {
        guard let id = selectedId else {
            return offers.first
        }
        return offers.first { $0.id == id } ?? offers.first
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                NIconButton(icon: .close, label: "Close") {
                    if !loading {
                        router.back()
                    }
                }
                .accessibilityIdentifier("plus-close")
                Spacer()
            }
            .padding(.horizontal, space(5))
            .padding(.top, space(2))

            if success {
                successBody
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: space(5)) {
                        hero
                        perksCard
                        if PurchasesService.isEnabled && store.me?.plan.plus != true {
                            plans
                            T("Snapping, weigh-ins and your streak stay free.", .small, muted: true)
                                .frame(maxWidth: .infinity)
                                .multilineTextAlignment(.center)
                        }
                        if let problem {
                            T(problem, .small, color: p.danger)
                        }
                    }
                    .padding(.horizontal, space(5))
                    .padding(.bottom, space(8))
                }
                footer
            }
        }
        .background(p.ground.ignoresSafeArea())
        .onAppear { alive = true }
        .onDisappear {
            alive = false
            action?.cancel()
            router.holding = false
        }
        .onChange(of: loading) { _, loading in
            router.holding = alive && loading
        }
        .task {
            if store.me == nil {
                _ = try? await store.refreshMe()
            }
            await loadOffers()
        }
        .sheet(item: $safari) { url in
            SafariSheet(url: url)
        }
        // Apple's own subscription sheet; Safari can't hand the web page to the App Store.
        .manageSubscriptionsSheet(isPresented: $manageOpen)
    }

    private var hero: some View
    {
        VStack(spacing: space(2)) {
            FeatureGlyph.sync.image(38)
                .foregroundStyle(p.onAccent)
                .frame(width: 76, height: 76)
                .background(p.accent, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                .lift(p, 1)
            T("nomnom Plus", .display)
                .dynamicTypeSize(...TypeStyle.title.maxSize)
            T("Your log, wherever you want it.", .body, muted: true)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, space(2))
    }

    private var perksCard: some View
    {
        NCard {
            ForEach(Array(plusFeatures.enumerated()), id: \.element.id) { index, feature in
                if index > 0 {
                    Spacer().frame(height: space(5))
                }
                HStack(alignment: .top, spacing: space(4)) {
                    FeatureGlyph.forKey(feature.key).image(26)
                        .foregroundStyle(p.accent)
                        .frame(width: 48, height: 48)
                        .background(p.accentSoft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    VStack(alignment: .leading, spacing: space(1)) {
                        T(feature.title, .label)
                        T(feature.blurb, .small, muted: true)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var plans: some View
    {
        if offerState == .loading {
            ProgressView().frame(maxWidth: .infinity).padding(.vertical, space(6))
        } else if offerState == .failed || offers.isEmpty {
            VStack(spacing: space(2)) {
                T("Plans aren't available right now.", .small, muted: true)
                NButton("Retry", kind: .soft, disabled: loading) {
                    Task { await loadOffers() }
                }
            }
            .frame(maxWidth: .infinity)
        } else {
            HStack(spacing: space(3)) {
                ForEach(offers) { offer in
                    planButton(offer)
                }
            }
        }
    }

    private func planButton(_ offer: PurchasesService.PlanOffer) -> some View
    {
        let on = selected?.id == offer.id
        return PressScale {
            selectedId = offer.id
        } label: {
            VStack(alignment: .leading, spacing: space(1)) {
                T(offer.label, .small, muted: true)
                Text(offer.price)
                    .font(.fredoka(26))
                    .monospacedDigit()
                    .foregroundStyle(p.ink)
                    .dynamicTypeSize(...TypeStyle.title.maxSize)
                T(offer.detail, .small, muted: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(space(4))
            .background(
                p.surface,
                in: RoundedRectangle(cornerRadius: 20, style: .continuous)
            )
            .overlay {
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .strokeBorder(on ? p.accent : p.sunk, lineWidth: on ? 2.5 : 1.5)
            }
        }
        .disabled(loading)
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityIdentifier("plus-plan-\(offer.id)")
    }

    @ViewBuilder
    private var footer: some View
    {
        VStack(spacing: space(2)) {
            if store.me?.plan.plus == true {
                T(store.me?.plan.source == .STORE ? "You have Plus." : "You have Plus, on the house.", .label, color: p.accent)
                    .accessibilityIdentifier("plus-on")
                if store.me?.plan.source == .STORE {
                    NButton("Manage subscription", kind: .soft) {
                        manageOpen = true
                    }
                    .accessibilityIdentifier("plus-manage")
                } else {
                    NButton("Done", kind: .soft) { router.back() }
                        .accessibilityIdentifier("plus-done")
                }
            } else if PurchasesService.isEnabled {
                NButton("Start Plus", loading: loading, disabled: selected == nil) {
                    start { await purchase() }
                }
                .accessibilityIdentifier("plus-start")
                legalLine
            } else {
                NButton("Coming soon", disabled: true) { }
                    .accessibilityIdentifier("plus-coming-soon")
            }
        }
        .padding(.horizontal, space(5))
        .padding(.bottom, space(6))
    }

    private var legalLine: some View
    {
        let renewal = selected?.id == "annual" ? "yearly" : "monthly"
        return VStack(spacing: space(1)) {
            Text("Renews \(renewal) until you cancel in your store account.")
                .font(.nunito(12))
                .foregroundStyle(p.inkMuted)
                .multilineTextAlignment(.center)
            HStack(spacing: space(2)) {
                PressScale(haptic: false) { start { await restore() } } label: {
                    Text("Restore purchases").font(.nunito(12)).underline().foregroundStyle(p.inkMuted)
                        .frame(minHeight: 44)
                }
                .disabled(loading)
                .accessibilityIdentifier("plus-restore")
                Text("·").foregroundStyle(p.inkMuted)
                PressScale(haptic: false) { safari = URL(string: "https://nomnom.clupai.com/terms")! } label: {
                    Text("Terms").font(.nunito(12)).underline().foregroundStyle(p.inkMuted)
                        .frame(minHeight: 44)
                }
                Text("·").foregroundStyle(p.inkMuted)
                PressScale(haptic: false) { safari = URL(string: "https://nomnom.clupai.com/privacy")! } label: {
                    Text("Privacy").font(.nunito(12)).underline().foregroundStyle(p.inkMuted)
                        .frame(minHeight: 44)
                }
            }
        }
        .frame(maxWidth: .infinity)
    }

    private var successBody: some View
    {
        VStack(spacing: space(4)) {
            Spacer()
            Icon.check.image(48).foregroundStyle(p.accent)
            T("You're on Plus", .display)
            T("Your perks should show up in a moment.", .body, muted: true)
            Spacer()
            NButton("Done") { router.back() }
                .accessibilityIdentifier("plus-done")
                .padding(.horizontal, space(5))
                .padding(.bottom, space(6))
        }
    }

    private func loadOffers() async
    {
        guard PurchasesService.isEnabled else {
            return
        }
        offerState = .loading
        offers = []
        selectedId = nil
        do {
            let list = try await PurchasesService.loadOffers()
            guard alive else {
                return
            }
            offers = list
            selectedId = list.first { $0.id == "annual" }?.id ?? list.first?.id
            offerState = .loaded
        } catch {
            guard alive else {
                return
            }
            offerState = .failed
        }
    }

    /// One store action at a time, cancelled when the paywall closes.
    private func start(_ work: @escaping () async -> Void)
    {
        guard !loading, action == nil else {
            return
        }
        action = Task {
            await work()
            action = nil
        }
    }

    private func accountId() async -> String?
    {
        if let id = store.me?.user.id {
            return id
        }
        return try? await store.refreshMe().user.id
    }

    private func purchase() async
    {
        guard let package = selected?.package, !loading, store.me?.plan.plus != true else {
            return
        }
        loading = true
        problem = nil
        defer { loading = false }
        guard let userId = await accountId() else {
            problem = "Can't reach nomnom. Check your connection."
            return
        }
        do {
            try await PurchasesService.purchase(package, userId: userId)
            let got = await pollPlus()
            guard !Task.isCancelled else {
                return
            }
            if got {
                success = true
            } else {
                problem = "Purchase went through, but Plus hasn't synced yet. Try Restore or open Settings in a minute."
            }
        } catch PurchasesService.PurchaseError.cancelled {
            return
        } catch {
            problem = "Couldn't start Plus. Try again."
        }
    }

    private func restore() async
    {
        guard !loading else {
            return
        }
        loading = true
        problem = nil
        defer { loading = false }
        guard let userId = await accountId() else {
            problem = "Can't reach nomnom. Check your connection."
            return
        }
        do {
            try await PurchasesService.restore(userId: userId)
            let got = await pollPlus()
            guard !Task.isCancelled else {
                return
            }
            if got {
                success = true
            } else {
                problem = "No active Plus found for this Apple ID."
            }
        } catch {
            problem = "Couldn't restore purchases."
        }
    }

    /// The webhook usually lands within a few seconds; give up after about 12,
    /// or as soon as the paywall closes.
    private func pollPlus() async -> Bool
    {
        let deadline = Date().addingTimeInterval(12)
        while Date() < deadline && !Task.isCancelled {
            try? await Task.sleep(for: .seconds(1))
            guard !Task.isCancelled else {
                return false
            }
            if let me = try? await store.refreshMe(), me.plan.plus {
                return true
            }
        }
        return false
    }
}

private struct SafariSheet: UIViewControllerRepresentable
{
    let url: URL

    func makeUIViewController(context: Context) -> SFSafariViewController
    {
        SFSafariViewController(url: url)
    }

    func updateUIViewController(_ uiViewController: SFSafariViewController, context: Context) {}
}

extension URL: @retroactive Identifiable
{
    public var id: String { absoluteString }
}
