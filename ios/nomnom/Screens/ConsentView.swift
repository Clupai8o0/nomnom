import SwiftUI

/// Apple 5.1.2(i): say which AI sees photos and get an explicit yes, once per device.
struct ConsentView: View
{
    @Environment(\.palette) private var p
    @Environment(Router.self) private var router

    let after: ConsentAfter
    var reason: String?

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: space(4)) {
                    consentArt
                    T("Claude reads your photo", .display, color: p.ink)
                        .dynamicTypeSize(...TypeStyle.title.maxSize)
                    if let reason {
                        T(reason, .small, muted: true).padding(.top, space(1))
                    }
                    VStack(alignment: .leading, spacing: space(4)) {
                        fact("Each meal or scale photo goes to **Claude, by Anthropic**, to read the calories or the number.")
                        fact("Anthropic doesn't train on it, and nomnom never stores the photo. It stays on your phone.")
                        fact("The number is an estimate, not medical advice.")
                    }
                    .padding(.top, space(2))
                }
                .padding(.horizontal, space(5))
                .padding(.top, space(3))
                .padding(.bottom, space(8))
            }
            VStack(spacing: space(2)) {
                NButton("OK, read my photos") {
                    AiConsent.set(true)
                    router.continueAfterConsent(after)
                }
                .accessibilityIdentifier("consent-allow")
                NButton("Not now, I'll type numbers", kind: .ghost) {
                    AiConsent.set(false)
                    router.continueAfterConsent(after)
                }
                .accessibilityIdentifier("consent-deny")
            }
            .padding(.horizontal, space(5))
            .padding(.bottom, space(6))
        }
        .background(p.ground.ignoresSafeArea())
    }

    private var consentArt: some View
    {
        ZStack {
            RoundedRectangle(cornerRadius: 28, style: .continuous)
                .fill(p.goldSoft)
                .frame(height: 220)
            ZStack {
                Circle()
                    .fill(
                        RadialGradient(
                            colors: [
                                Color(hex: 0xF5F1E8),
                                Color(hex: 0xE6DFD0),
                                Color(hex: 0xF5F1E8),
                            ],
                            center: .center,
                            startRadius: 0,
                            endRadius: 75
                        )
                    )
                    .frame(width: 150, height: 150)
                    .shadow(color: .black.opacity(0.18), radius: 18, y: 8)
                Circle().fill(Color(hex: 0xE0A33F)).frame(width: 46, height: 40).offset(x: -22, y: -10)
                Circle().fill(Color(hex: 0x5F8F3A)).frame(width: 40, height: 36).offset(x: 12, y: 20)
                Circle().fill(Color(hex: 0xC4532C)).frame(width: 30, height: 28).offset(x: -16, y: 30)
            }
        }
        .accessibilityHidden(true)
    }

    private func fact(_ text: String) -> some View
    {
        HStack(alignment: .top, spacing: space(3)) {
            Icon.check.image(22).foregroundStyle(p.accent).padding(.top, 2)
            Text(LocalizedStringKey(text))
                .font(.nunito(17, weight: .semibold))
                .dynamicTypeSize(...TypeStyle.body.maxSize)
                .foregroundStyle(p.ink)
        }
    }
}