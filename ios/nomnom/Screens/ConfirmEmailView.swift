import SwiftUI

/// Prove the mailbox of an email sign-up with the 6-digit code we email
/// (docs/launch/email-code.md). Shown after an email sign-up, and from Settings.
struct ConfirmEmailView: View
{
    @Environment(\.palette) private var p
    @Environment(Router.self) private var router
    @Environment(AppStore.self) private var store

    /// Confirmed, already verified, or "Later": go on (home, or back to Settings).
    let onDone: () -> Void
    /// The session died (401) while on this screen.
    var onSignedOut: () -> Void = {}

    @State private var code = ""
    @State private var busy = false
    @State private var sending = false
    @State private var started = false
    @State private var finished = false
    @State private var resendAt: Date?
    @State private var problem: String?
    @FocusState private var focused: Bool

    private var email: String {
        store.me?.user.email ?? "your email"
    }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    T("Check your email", .display).padding(.top, space(2))
                    T("We sent a 6-digit code to \(email)", .body, muted: true)
                        .padding(.top, space(1))
                        .accessibilityIdentifier("confirm-email-sent-to")

                    VStack(alignment: .leading, spacing: space(2)) {
                        T("Code", .label)
                        TextField("", text: $code, prompt: Text("123456").foregroundStyle(p.inkMuted))
                            .keyboardType(.numberPad)
                            .textContentType(.oneTimeCode)
                            .autocorrectionDisabled()
                            .focused($focused)
                            .disabled(busy)
                            .modifier(InputStyle())
                            .accessibilityLabel("6-digit code")
                            .accessibilityIdentifier("confirm-email-code")
                            .onChange(of: code) { _, value in
                                typed(value)
                            }
                        if let problem {
                            T(problem, .label, color: p.danger)
                                .padding(.top, space(1))
                                .accessibilityIdentifier("confirm-email-problem")
                        }
                        resendLink
                    }
                    .padding(.top, space(8))

                    Spacer(minLength: 0)

                    NButton("Confirm", loading: busy, disabled: code.count != 6) { submit() }
                        .padding(.top, space(8))
                        .accessibilityIdentifier("confirm-email-submit")
                    NButton("Later", kind: .ghost, disabled: busy) { finish() }
                        .padding(.top, space(2))
                        .accessibilityIdentifier("confirm-email-later")
                }
                .padding(.horizontal, space(6))
                .padding(.top, space(8))
                .padding(.bottom, space(6))
                .frame(minHeight: geo.size.height)
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .background(p.ground.ignoresSafeArea())
        // A reply landing after Back must not navigate again.
        .onDisappear { finished = true }
        .task {
            guard !started else {
                return
            }
            started = true
            focused = true
            await send()
        }
    }

    /// "Send a new code", counting down `retryAfterSeconds` first.
    private var resendLink: some View
    {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let left = resendAt.map { max(0, Int(ceil($0.timeIntervalSince(context.date)))) } ?? 0
            PressScale(haptic: false) {
                Task { await send() }
            } label: {
                if left > 0 {
                    T("Send a new code in \(left)s", .small, muted: true, numeric: true)
                } else {
                    T("Send a new code", .small, color: sending || busy ? p.inkMuted : p.accent)
                }
            }
            .disabled(left > 0 || sending || busy)
            .frame(maxWidth: .infinity, alignment: .leading)
            .frame(minHeight: 44)
            .padding(.top, space(1))
            .accessibilityIdentifier("confirm-email-resend")
        }
    }

    /// Digits only, at most six; the sixth digit submits.
    private func typed(_ value: String)
    {
        let digits = String(value.filter(\.isASCII).filter(\.isNumber).prefix(6))
        if digits != value {
            code = digits
            return
        }
        if !digits.isEmpty {
            problem = nil
        }
        if digits.count == 6 {
            submit()
        }
    }

    private func send() async
    {
        guard !sending, !finished else {
            return
        }
        sending = true
        defer { sending = false }
        do {
            let reply = try await API.sendEmailCode()
            if reply.verified {
                await confirmed()
                return
            }
            // A failed send stays on screen until one really goes.
            if reply.sent {
                code = ""
                problem = nil
            }
            resendAt = reply.retryAfterSeconds > 0
                ? Date().addingTimeInterval(TimeInterval(reply.retryAfterSeconds))
                : nil
        } catch {
            if error.status == 503 {
                // The server already started its one-minute wait.
                resendAt = Date().addingTimeInterval(60)
            }
            fail(error)
        }
    }

    private func submit()
    {
        guard code.count == 6, !busy, !finished else {
            return
        }
        let attempt = code
        busy = true
        problem = nil
        Task {
            defer { busy = false }
            do throws(ApiFailure) {
                let reply = try await API.confirmEmail(ConfirmEmailRequest(code: attempt))
                if reply.verified {
                    await confirmed()
                }
            } catch {
                // A wrong or used-up code is cleared for the next try; a dropped
                // connection keeps it so Confirm can send it again.
                if error.status != 0 {
                    code = ""
                }
                fail(error)
                // The field was disabled while busy; enable it before focusing.
                busy = false
                focused = true
            }
        }
    }

    private func fail(_ error: ApiFailure)
    {
        if error.isUnauthorized {
            finished = true
            router.toSignIn()
            onSignedOut()
            return
        }
        problem = error.status == 0 ? "Can't reach nomnom. Check your connection." : error.message
    }

    private func confirmed() async
    {
        _ = try? await store.refreshMe()
        finish()
    }

    private func finish()
    {
        guard !finished else {
            return
        }
        finished = true
        focused = false
        onDone()
    }
}
