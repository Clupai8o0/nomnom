import AuthenticationServices
import SwiftUI

/// Sign in or create an account; the session lasts 90 days in the keychain.
struct SignInView: View
{
    @Environment(\.palette) private var p
    @Environment(Router.self) private var router
    @Environment(AppStore.self) private var store
    @Environment(\.webAuthenticationSession) private var webAuth
    @Environment(\.colorScheme) private var scheme

    @State private var mode: Mode = .signIn
    @State private var email = ""
    @State private var password = ""
    @State private var showPassword = false
    @State private var busy = false
    @State private var googleBusy = false
    @State private var appleBusy = false
    @State private var apple = AppleSignIn()
    @State private var problem: String?
    @State private var safari: URL?
    /// An email sign-up waiting on its 6-digit code before home.
    @State private var confirming = false
    @FocusState private var field: Field?

    private enum Mode
    {
        case signIn, signUp
    }

    private enum Field
    {
        case email, password
    }

    private var passwordLeft: Int {
        max(0, 12 - password.count)
    }

    private var canCreate: Bool {
        let address = email.trimmingCharacters(in: .whitespacesAndNewlines)
        return address.contains("@") && password.count >= 12
    }

    var body: some View {
        if confirming {
            ConfirmEmailView {
                router.didSignIn()
            } onSignedOut: {
                confirming = false
            }
            .transition(.opacity)
        } else {
            form
        }
    }

    private var form: some View
    {
        GeometryReader { geo in
            // The scroll view runs under both bars, so measure the whole screen.
            let screen = geo.size.height + geo.safeAreaInsets.top + geo.safeAreaInsets.bottom
            let art = lemonHeight(width: geo.size.width, screen: screen)
            ScrollView {
                VStack(spacing: 0) {
                    lemonArt(width: geo.size.width, height: art)
                    VStack(alignment: .leading, spacing: 0) {
                        if mode == .signUp {
                            T("Make your account", .display)
                            T("So your streak follows you to a new phone.", .body, muted: true).padding(.top, space(1))
                            socialBlock.padding(.top, space(8))
                            orDivider.padding(.top, space(4))
                            emailFields.padding(.top, space(4))
                        } else {
                            VStack(spacing: space(1)) {
                                T("nomnom", .display)
                                T("Snap it. Log it. Keep the streak.", .body, muted: true)
                            }
                            .frame(maxWidth: .infinity)
                            emailFields.padding(.top, space(8))
                        }

                        if let problem {
                            T(problem, .label, color: p.danger).padding(.top, space(3))
                        }

                        Spacer(minLength: 0)

                        if mode == .signUp {
                            NButton("Create account", loading: busy, disabled: !canCreate) { createAccount() }
                                .padding(.top, space(8))
                                .accessibilityIdentifier("signup-create")
                            NButton("I already have one", kind: .ghost, disabled: anyBusy) { mode = .signIn; showPassword = false; problem = nil }
                                .padding(.top, space(2))
                                .accessibilityIdentifier("signup-have-account")
                        } else {
                            NButton("Sign in", loading: busy) { submit() }
                                .padding(.top, space(4))
                                .accessibilityIdentifier("sign-in")
                            socialBlock.padding(.top, space(3))
                            NButton("Create an account", kind: .ghost, disabled: anyBusy) { mode = .signUp; showPassword = false; problem = nil }
                                .padding(.top, space(2))
                                .accessibilityIdentifier("signup-open")
                        }
                    }
                    .padding(.horizontal, space(6))
                    .padding(.top, mode == .signUp ? space(6) : space(2))
                    .padding(.bottom, space(6) + geo.safeAreaInsets.bottom)
                    .frame(minHeight: screen - art, alignment: .top)
                }
            }
            .ignoresSafeArea(.container, edges: [.top, .bottom])
        }
        .scrollDismissesKeyboard(.interactively)
        .background(p.ground.ignoresSafeArea())
        .sheet(item: $safari) { url in
            SafariSheet(url: url)
        }
    }

    /// The art block: tall on sign-in, a short strip on sign-up so the form fits.
    private func lemonHeight(width: CGFloat, screen: CGFloat) -> CGFloat
    {
        // Only the bottom half of the lemon shows; the rest hangs off the top edge.
        let half = (width * Self.lemonScale * Self.lemonAspect / 2).rounded()
        return mode == .signUp ? min(half, (screen * 0.22).rounded()) : half
    }

    /// Height over width of the SignInLemon image.
    private static let lemonAspect: CGFloat = 870 / 900

    /// How much wider than the screen the lemon is.
    private static let lemonScale: CGFloat = 1.2

    /// A bitten lemon hanging off the top edge, nudged left so the bite stays in view.
    private func lemonArt(width: CGFloat, height: CGFloat) -> some View
    {
        let side = (width * Self.lemonScale).rounded()
        return Image("SignInLemon")
            .resizable()
            .frame(width: side, height: (side * Self.lemonAspect).rounded())
            .offset(x: -(width * 0.05).rounded())
            .frame(width: width, height: height, alignment: .bottom)
            .clipped()
            .accessibilityHidden(true)
    }

    private var orDivider: some View
    {
        HStack(spacing: space(3)) {
            Rectangle().fill(p.sunk).frame(height: 1)
            T("or with email", .small, muted: true)
            Rectangle().fill(p.sunk).frame(height: 1)
        }
    }

    @ViewBuilder
    private var emailFields: some View
    {
        VStack(alignment: .leading, spacing: space(2)) {
            if mode == .signUp {
                T("Email", .label)
            } else {
                T("Email", .small, muted: true)
            }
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
                .accessibilityIdentifier(mode == .signUp ? "signup-email" : "email")
            if mode == .signUp {
                T("Password", .label).padding(.top, space(2))
            } else {
                T("Password", .small, muted: true).padding(.top, space(2))
            }
            HStack {
                Group {
                    if showPassword {
                        TextField("", text: $password)
                    } else {
                        SecureField("", text: $password)
                    }
                }
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textContentType(mode == .signUp ? .newPassword : .password)
                .submitLabel(mode == .signUp ? .done : .go)
                .focused($field, equals: .password)
                .onSubmit {
                    if mode == .signUp {
                        createAccount()
                    } else {
                        submit()
                    }
                }
                .accessibilityLabel("Password")
                .accessibilityIdentifier(mode == .signUp ? "signup-password" : "password")
                PressScale(haptic: false) { showPassword.toggle() } label: {
                    T(showPassword ? "Hide" : "Show", .small, color: p.accent)
                }
                .frame(minWidth: 44, minHeight: 44)
                .accessibilityLabel(showPassword ? "Hide password" : "Show password")
                .accessibilityIdentifier(mode == .signUp ? "signup-show-password" : "show-password")
            }
            .modifier(InputStyle())
            if mode == .signUp {
                T(passwordLeft == 0
                  ? "At least 12 characters."
                  : "At least 12 characters. \(passwordLeft) to go.",
                  .small, muted: true, numeric: true)
            } else {
                PressScale(haptic: false) {
                    safari = Config.apiBase.appending(path: "forgot-password")
                } label: {
                    T("Forgot password?", .small, color: p.accent)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .frame(minHeight: 44)
                .padding(.top, space(1))
                .accessibilityIdentifier("signin-forgot")
            }
        }
    }

    private var socialBlock: some View
    {
        VStack(spacing: space(3)) {
            BrandButton("Continue with Apple", loading: appleBusy,
                        fill: scheme == .dark ? .white : .black,
                        ink: scheme == .dark ? .black : .white) {
                Image(systemName: "apple.logo").font(.system(size: 20, weight: .medium))
            } action: {
                signInWithApple()
            }
            .accessibilityIdentifier(mode == .signUp ? "signup-apple" : "apple")
            BrandButton("Continue with Google", loading: googleBusy,
                        fill: scheme == .dark ? Color(hex: 0x131314) : Color(hex: 0xF2F2F2),
                        ink: scheme == .dark ? Color(hex: 0xE3E3E3) : Color(hex: 0x1F1F1F),
                        stroke: scheme == .dark ? Color(hex: 0x8E918F) : nil) {
                Image("GoogleG").resizable().frame(width: 20, height: 20)
            } action: {
                google()
            }
            .accessibilityIdentifier(mode == .signUp ? "signup-google" : "google")
        }
    }

    private func createAccount()
    {
        let address = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard canCreate else {
            return
        }
        guard !anyBusy else {
            return
        }
        let name = String(address.split(separator: "@").first ?? Substring(address))
        busy = true
        problem = nil
        Task {
            defer { busy = false }
            do throws(Session.SignInError) {
                try await Session.signUp(email: address, password: password, name: name)
                password = ""
                await signedUp()
            } catch {
                problem = Self.describe(error, signUp: true)
            }
        }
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
                await signedIn()
            } catch {
                problem = Self.describe(error, signUp: false)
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
                await signedIn()
            } catch .cancelled {
                return
            } catch {
                problem = Self.describe(error, signUp: mode == .signUp)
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
                problem = Self.describe(.appleUnavailable, signUp: mode == .signUp)
                return
            } catch {
                problem = "Apple sign-in didn't finish. Try again."
                return
            }
            do throws(Session.SignInError) {
                try await Session.signInWithApple(idToken: result.idToken, nonce: result.nonce)
                if let code = result.authorizationCode {
                    Task { try? await API.appleToken(authorizationCode: code) }
                }
                await signedIn()
            } catch {
                problem = Self.describe(error, signUp: mode == .signUp)
            }
        }
    }

    private func signedIn() async
    {
        Keychain.delete(StoreKey.onboardingSkipped)
        store.signedOut()
        router.didSignIn()
        _ = try? await store.refreshMe()
    }

    /// An email sign-up asks for the emailed code first, when the server offers it
    /// (`me.confirmEmail`); otherwise, or when /me can't load, it goes home as before.
    private func signedUp() async
    {
        Keychain.delete(StoreKey.onboardingSkipped)
        store.signedOut()
        // Skip the code only when the server says so; a failed /me still offers it.
        let me = try? await store.refreshMe()
        if me == nil || me?.confirmEmail == true {
            withAnimation(.easeOut(duration: 0.2)) {
                confirming = true
            }
        } else {
            router.didSignIn()
        }
    }

    private static func describe(_ error: Session.SignInError, signUp: Bool) -> String
    {
        switch error {
        case .wrongPassword:
            return "That email and password don't match."
        case .offline:
            return "Can't reach nomnom. Check your connection."
        case .googleOff:
            return "Google sign-in isn't switched on yet."
        case .wrongGoogle:
            return signUp ? "Google sign-in didn't work. Try email instead." : "That Google account isn't your nomnom account."
        case .appleOff:
            return "Apple sign-in isn't switched on yet."
        case .wrongApple:
            return signUp
                ? "Apple sign-in didn't work. Try email instead."
                : "That Apple ID isn't your nomnom account. Share your email when Apple asks."
        case .appleUnavailable:
            return "Apple sign-in isn't set up for this build yet."
        case .cancelled:
            return "Sign-in was cancelled."
        case .accountExists:
            return "That email already has an account. Sign in instead."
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