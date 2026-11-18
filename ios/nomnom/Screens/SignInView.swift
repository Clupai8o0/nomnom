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

    @State private var email = ""
    @State private var password = ""
    @State private var busy = false
    @State private var googleBusy = false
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
                    NButton("Continue with Google", kind: .soft, loading: googleBusy) { google() }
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
        guard !busy, !googleBusy else {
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
        guard !busy, !googleBusy else {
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
        case .cancelled:
            return "Google sign-in was cancelled."
        case .other(let message):
            return message
        }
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
