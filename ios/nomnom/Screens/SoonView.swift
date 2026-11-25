import SwiftUI

/// Waitlist features from GET /me — join without an app update when the server adds one.
struct SoonView: View
{
    @Environment(\.palette) private var p
    @Environment(Router.self) private var router
    @Environment(AppStore.self) private var store

    @State private var busyKey: String?
    @State private var error: String?

    private var waitlist: [MeFeature]
    {
        store.me?.features.filter { $0.status == "waitlist" } ?? []
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: space(4)) {
                HStack {
                    NIconButton(icon: .back, label: "Back") { router.back() }
                        .accessibilityIdentifier("soon-back")
                    T("Coming soon", .title)
                        .frame(maxWidth: .infinity)
                    Color.clear.frame(width: 44, height: 44)
                }
                VStack(alignment: .leading, spacing: space(2)) {
                    T("What we're making next", .display)
                        .dynamicTypeSize(...TypeStyle.title.maxSize)
                    T("Join a list and you'll be first in when it's ready. One email, no spam.", .body, muted: true)
                }
                .padding(.horizontal, space(1))

                ForEach(waitlist) { feature in
                    featureCard(feature)
                }
                if let error {
                    T(error, .small, color: p.danger)
                }
            }
            .padding(.horizontal, space(5))
            .padding(.top, space(3))
            .padding(.bottom, space(10))
        }
        .background(p.ground.ignoresSafeArea())
        .task { _ = try? await store.refreshMe() }
    }

    private func featureCard(_ feature: MeFeature) -> some View
    {
        NCard {
            HStack(alignment: .top, spacing: space(4)) {
                FeatureGlyph.forKey(feature.key).image(26)
                    .foregroundStyle(p.ink)
                    .frame(width: 48, height: 48)
                    .background(p.goldSoft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                VStack(alignment: .leading, spacing: space(1)) {
                    T(feature.title, .display, color: p.ink)
                        .dynamicTypeSize(...TypeStyle.label.maxSize)
                    T(feature.blurb, .small, muted: true)
                }
            }
            if feature.joined {
                joinedRow
                    .padding(.top, space(4))
                    .accessibilityIdentifier("soon-joined-\(feature.key)")
            } else {
                NButton("Join the waitlist", kind: .soft, loading: busyKey == feature.key, minHeight: 48) {
                    Task { await join(feature.key) }
                }
                .padding(.top, space(4))
                .accessibilityIdentifier("soon-join-\(feature.key)")
            }
        }
    }

    private var joinedRow: some View
    {
        HStack(spacing: space(2)) {
            Icon.check.image(20).foregroundStyle(p.accent)
            T("You're on the list", .label, muted: true)
        }
        .frame(maxWidth: .infinity, minHeight: 48)
        .background(p.sunk, in: RoundedRectangle(cornerRadius: Radius.chip, style: .continuous))
    }

    private func join(_ key: String) async
    {
        guard busyKey == nil else {
            return
        }
        busyKey = key
        error = nil
        defer { busyKey = nil }
        let token = store.epoch
        do {
            let view = try await API.joinWaitlist(key)
            // Signed out, or into another account, while this was in flight.
            guard store.sameSession(token), var me = store.me else {
                return
            }
            let joined = Set(view.joined)
            me.features = me.features.map { f in
                var copy = f
                if f.status == "waitlist" {
                    copy.joined = joined.contains(f.key)
                }
                return copy
            }
            store.applyMe(me)
        } catch let failure as ApiFailure {
            if failure.isUnauthorized {
                router.toSignIn()
                return
            }
            self.error = failure.message
        } catch {
            self.error = "Couldn't join that list. Try again."
        }
    }
}