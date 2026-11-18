import AuthenticationServices
import SwiftUI

/// Sign in once; the session lasts 90 days and lives in the keychain.
/// There is no sign-up: accounts are made on the server.
struct SignInView: View
{
    @Environment(\.palette) private var p
    @Environment(Router.self) private var router
    @Environment(AppStore.self) private var store
    @Environment(\.webAuthenticationSession) private var webAuth
    @Environment(\.colorScheme) private var scheme

    @State private var email = ""
    @State private var password = ""
    @State private var busy = false
    @State private var googleBusy = false
    @State private var appleBusy = false
    @State private var apple = AppleSignIn()
    @State private var problem: String?
    @FocusState private var field: Field?

    private enum Field
    {
        case email, password
    }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    AppTile(size: 64)
                    T("nomnom", .display).padding(.top, space(6))
                    T("Snap it. Log it. Keep the streak.", .body, muted: true).padding(.top, space(1))

                    VStack(alignment: .leading, spacing: space(2)) {
                        T("Email", .small, muted: true)
                        TextField("", text: $email, prompt: Text("you@example.com").foregroundStyle(p.inkMuted))
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .keyboardType(.emailAddress)
                            .textContentType(.emailAddress)
                            .submitLabel(.next)
                            .focused($field, equals: .email)
                            .onSubmit { field = .password }
                            .modifier(InputStyle())
                            .accessibilityLabel("Email")
                            .accessibilityIdentifier("email")
                        T("Password", .small, muted: true).padding(.top, space(2))
                        SecureField("", text: $password)
                            .textContentType(.password)
                            .submitLabel(.go)
                            .focused($field, equals: .password)
                            .onSubmit { submit() }
                            .modifier(InputStyle())
                            .accessibilityLabel("Password")
                            .accessibilityIdentifier("password")
                    }
                    .padding(.top, space(10))

                    if let problem {
                        T(problem, .label, color: p.danger).padding(.top, space(3))
                    }

                    Spacer(minLength: 0)

                    NButton("Sign in", loading: busy) { submit() }
                        .padding(.top, space(8))
                        .accessibilityIdentifier("sign-in")
                    // Each brand's own colours, per Apple's and Google's button rules.
                    BrandButton("Continue with Apple", loading: appleBusy,
                                fill: scheme == .dark ? .white : .black,
                                ink: scheme == .dark ? .black : .white) {
                        Image(systemName: "apple.logo").font(.system(size: 20, weight: .medium))
                    } action: {
                        signInWithApple()
                    }
                    .padding(.top, space(3))
                    .accessibilityIdentifier("apple")
                    BrandButton("Continue with Google", loading: googleBusy,
                                fill: scheme == .dark ? Color(hex: 0x131314) : Color(hex: 0xF2F2F2),
                                ink: scheme == .dark ? Color(hex: 0xE3E3E3) : Color(hex: 0x1F1F1F),
                                stroke: scheme == .dark ? Color(hex: 0x8E918F) : nil) {
                        Image("GoogleG").resizable().frame(width: 20, height: 20)
                    } action: {
                        google()
                    }
                    .padding(.top, space(3))
                    .accessibilityIdentifier("google")
                }
                .padding(.horizontal, space(6))
                .padding(.top, space(16))
                .padding(.bottom, space(6))
                .frame(minHeight: geo.size.height)
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .background(p.ground.ignoresSafeArea())
    }

    private func submit()
    {
        let address = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !address.isEmpty, !password.isEmpty else {
            problem = "Enter your email and password."
            return
        }
        guard !anyBusy else {
            return
        }
        busy = true
        problem = nil
        Task {
            defer { busy = false }
            do throws(Session.SignInError) {
                try await Session.signIn(email: address, password: password)
                password = ""
                signedIn()
            } catch {
                problem = Self.describe(error)
            }
        }
    }

    private func google()
    {
        guard !anyBusy else {
            return
        }
        googleBusy = true
        problem = nil
        Task {
            defer { googleBusy = false }
            do throws(Session.SignInError) {
                let start = try await Session.googleStartURL()
                let back: URL
                do {
                    back = try await webAuth.authenticate(using: start, callbackURLScheme: "nomnom",
                                                          preferredBrowserSession: .shared)
                } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
                    return
                } catch {
                    problem = "Google sign-in didn't finish. Try again."
                    return
                }
                try Session.finishGoogle(back)
                signedIn()
            } catch .cancelled {
                return
            } catch {
                problem = Self.describe(error)
            }
        }
    }

    private var anyBusy: Bool {
        busy || googleBusy || appleBusy
    }

    private func signInWithApple()
    {
        guard !anyBusy else {
            return
        }
        appleBusy = true
        problem = nil
        Task {
            defer { appleBusy = false }
            let result: AppleSignIn.Result
            do {
                result = try await apple.run()
            } catch let error as ASAuthorizationError where error.code == .canceled {
                return
            } catch let error as ASAuthorizationError where error.code == .unknown {
                problem = Self.describe(.appleUnavailable)
                return
            } catch {
                problem = "Apple sign-in didn't finish. Try again."
                return
            }
            do throws(Session.SignInError) {
                try await Session.signInWithApple(idToken: result.idToken, nonce: result.nonce)
                signedIn()
            } catch {
                problem = Self.describe(error)
            }
        }
    }

    private func signedIn()
    {
        // A new sign-in is a new session, however the last one ended:
        // reset the first-run check and the skip choice.
        Keychain.delete(StoreKey.onboardingSkipped)
        store.signedOut()
        router.didSignIn()
    }

    private static func describe(_ error: Session.SignInError) -> String
    {
        switch error {
        case .wrongPassword:
            return "That email and password don't match."
        case .offline:
            return "Can't reach nomnom. Check your connection."
        case .googleOff:
            return "Google sign-in isn't switched on yet."
        case .wrongGoogle:
            return "That Google account isn't your nomnom account."
        case .appleOff:
            return "Apple sign-in isn't switched on yet."
        case .wrongApple:
            return "That Apple ID isn't your nomnom account. Share your email when Apple asks."
        case .appleUnavailable:
            return "Apple sign-in isn't set up for this build yet."
        case .cancelled:
            return "Sign-in was cancelled."
        case .other(let message):
            return message
        }
    }
}

/// A sign-in button in another company's colours, shaped like ours.
private struct BrandButton<Logo: View>: View
{
    let label: String
    var loading = false
    let fill: Color
    let ink: Color
    var stroke: Color?
    @ViewBuilder var logo: Logo
    let action: () -> Void

    init(_ label: String, loading: Bool, fill: Color, ink: Color, stroke: Color? = nil,
         @ViewBuilder logo: () -> Logo, action: @escaping () -> Void)
    {
        self.label = label
        self.loading = loading
        self.fill = fill
        self.ink = ink
        self.stroke = stroke
        self.logo = logo()
        self.action = action
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Radius.chip, style: .continuous)
        PressScale(dim: false, action: action) {
            ZStack {
                if loading {
                    ProgressView().tint(ink)
                } else {
                    HStack(spacing: space(3)) {
                        logo
                        Text(label)
                            .font(.nunito(17, weight: .semibold))
                            .dynamicTypeSize(...TypeStyle.label.maxSize)
                    }
                    .foregroundStyle(ink)
                }
            }
            .frame(maxWidth: .infinity, minHeight: 60)
            .padding(.horizontal, space(6))
            .background(fill, in: shape)
            .overlay {
                if let stroke {
                    shape.strokeBorder(stroke, lineWidth: 1)
                }
            }
            .contentShape(shape)
        }
        .accessibilityLabel(label)
    }
}

/// A sunk, rounded text field.
struct InputStyle: ViewModifier
{
    @Environment(\.palette) private var p

    func body(content: Content) -> some View
    {
        content
            .font(.nunito(17, weight: .semibold))
            .foregroundStyle(p.ink)
            .tint(p.accent)
            .padding(.horizontal, space(4))
            .frame(minHeight: 56)
            .background(p.sunk, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
    }
}
