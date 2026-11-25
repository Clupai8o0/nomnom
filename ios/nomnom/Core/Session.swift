import Foundation

/// The Better Auth session cookie, kept in the keychain. Sessions last 90 days
/// on the server and refresh daily, so signing in is a once-a-season thing.
/// Every response may carry a fresh Set-Cookie; `absorb` keeps it.
enum Session
{
    /// Bumped whenever the session is dropped (sign-out, sign-in, 401). A reply
    /// to a request sent under an older generation belongs to a gone session.
    private(set) static var generation = 0
    private static var jar: [String: String] = load()

    private static func load() -> [String: String]
    {
        guard let raw = Keychain.get(StoreKey.cookies),
              let data = raw.data(using: .utf8),
              let dict = try? JSONDecoder().decode([String: String].self, from: data) else {
            return [:]
        }
        return dict
    }

    private static func save()
    {
        let data = (try? JSONEncoder().encode(jar)) ?? Data("{}".utf8)
        Keychain.set(StoreKey.cookies, String(decoding: data, as: UTF8.self))
    }

    static var hasCookie: Bool {
        jar.keys.contains { $0.hasSuffix("session_token") }
    }

    /// The Cookie header to send, or nil when signed out.
    static var cookieHeader: String? {
        jar.isEmpty ? nil : jar.sorted { $0.key < $1.key }.map { "\($0.key)=\($0.value)" }.joined(separator: "; ")
    }

    /// Keep any cookies a response set; drop the ones it expired.
    static func absorb(_ response: HTTPURLResponse)
    {
        keep(cookies(of: response))
    }

    private static func cookies(of response: HTTPURLResponse) -> [HTTPCookie]
    {
        let headers = response.allHeaderFields.reduce(into: [String: String]()) { out, pair in
            if let k = pair.key as? String, let v = pair.value as? String {
                out[k] = v
            }
        }
        return HTTPCookie.cookies(withResponseHeaderFields: headers, for: response.url ?? Config.apiBase)
    }

    private static func keep(_ cookies: [HTTPCookie])
    {
        guard !cookies.isEmpty else {
            return
        }
        for cookie in cookies {
            if cookie.value.isEmpty || (cookie.expiresDate.map { $0 < Date() } ?? false) {
                jar.removeValue(forKey: cookie.name)
            } else {
                jar[cookie.name] = cookie.value
            }
        }
        save()
    }

    /// Drop the stored session even when the sign-out call never reached the server.
    static func forget()
    {
        generation += 1
        jar = [:]
        save()
    }

    enum SignInError: Error
    {
        case wrongPassword
        case offline
        /// The server has no Google client configured yet.
        case googleOff
        /// Google signed in someone who isn't the one nomnom account.
        case wrongGoogle
        /// The server has no Apple keys configured yet.
        case appleOff
        /// Apple signed in someone who isn't the one nomnom account (often
        /// "Hide My Email", which gives nomnom a relay address it can't match).
        case wrongApple
        /// This build can't use Sign in with Apple: the free Apple team can't
        /// carry the entitlement (ASAuthorizationError 1000).
        case appleUnavailable
        /// The person backed out on Google's or Apple's own screen.
        case cancelled
        case accountExists
        case other(String)
    }

    /// Where the Google flow comes back to. Trusted in lib/auth.ts; the Expo
    /// plugin adds `?cookie=<Set-Cookie>` (or Better Auth adds `?error=`).
    private static let googleReturn = "nomnom://"

    /// Step 1 of Google sign-in, the same dance as Better Auth's Expo client:
    /// ask for Google's URL, then wrap it in the plugin's proxy, which sets the
    /// OAuth state cookie inside the browser before sending it on to Google.
    static func googleStartURL() async throws(SignInError) -> URL
    {
        var request = URLRequest(url: Config.apiBase.appending(path: "api/auth/sign-in/social"))
        request.httpMethod = "POST"
        request.timeoutInterval = 15
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(Config.origin, forHTTPHeaderField: "Origin")
        request.setValue("true", forHTTPHeaderField: "x-skip-oauth-proxy")
        request.httpBody = try? JSONEncoder().encode([
            "provider": "google",
            "callbackURL": googleReturn,
            "errorCallbackURL": googleReturn,
        ])
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await API.session.data(for: request)
        } catch {
            throw .offline
        }
        guard let http = response as? HTTPURLResponse else {
            throw .offline
        }
        if http.statusCode == 404 {
            throw .googleOff
        }
        struct Reply: Decodable
        {
            let url: String
        }
        guard (200..<300).contains(http.statusCode),
              let reply = try? JSONDecoder().decode(Reply.self, from: data) else {
            let message = (try? JSONDecoder().decode([String: String].self, from: data))?["message"]
            throw .other(message ?? "Couldn't start Google sign-in (\(http.statusCode)).")
        }
        // Only set when the server keeps OAuth state in a cookie, not the database.
        let state = cookies(of: http).first { $0.name.hasSuffix(".oauth_state") }?.value
        var query = "authorizationURL=\(escape(reply.url))"
        if let state {
            query += "&oauthState=\(escape(state))"
        }
        var proxy = URLComponents(url: Config.apiBase.appending(path: "api/auth/expo-authorization-proxy"),
                                  resolvingAgainstBaseURL: false)
        proxy?.percentEncodedQuery = query
        guard let url = proxy?.url else {
            throw .other("Couldn't start Google sign-in.")
        }
        return url
    }

    /// Step 2: the browser came back to `nomnom://`. Keep the session it carries.
    static func finishGoogle(_ returned: URL) throws(SignInError)
    {
        // The server builds this query with URLSearchParams, which writes a space
        // as "+". queryItems keeps "+" literally, so turn it back first; a real
        // plus arrives as %2B and survives.
        var parts = URLComponents(url: returned, resolvingAgainstBaseURL: false) ?? URLComponents()
        let query = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%20")
        parts.percentEncodedQuery = query
        let items = parts.queryItems ?? []
        let value = { (name: String) in items.first { $0.name == name }?.value }
        if let error = value("error") {
            // Codes from Better Auth's callback (link-account.mjs, errors.mjs).
            switch error {
            case "access_denied":
                throw .cancelled
            case "signup_disabled", "unable_to_create_user", "account_not_linked",
                 "email_does_not_match", "email_not_verified":
                throw .wrongGoogle
            default:
                throw .other("Google sign-in didn't work (\(error)).")
            }
        }
        guard let setCookie = value("cookie") else {
            throw .other("Signed in, but no session came back.")
        }
        let cookies = HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": setCookie], for: Config.apiBase)
        forget()
        keep(cookies)
        if !hasCookie {
            throw .other("Signed in, but no session came back.")
        }
        Keychain.set(StoreKey.signInProvider, "google")
    }

    /// Sign in with the ID token from Apple's own sheet. `nonce` is the raw
    /// value; Apple saw its SHA-256, and the server checks either form.
    static func signInWithApple(idToken: String, nonce: String) async throws(SignInError)
    {
        struct Body: Encodable
        {
            struct Token: Encodable
            {
                let token: String
                let nonce: String
            }

            let provider = "apple"
            let idToken: Token
        }
        var request = URLRequest(url: Config.apiBase.appending(path: "api/auth/sign-in/social"))
        request.httpMethod = "POST"
        request.timeoutInterval = 15
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(Config.origin, forHTTPHeaderField: "Origin")
        request.httpBody = try? JSONEncoder().encode(Body(idToken: .init(token: idToken, nonce: nonce)))
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await API.session.data(for: request)
        } catch {
            throw .offline
        }
        guard let http = response as? HTTPURLResponse else {
            throw .offline
        }
        if http.statusCode == 404 {
            throw .appleOff
        }
        // Better Auth answers 401 both for a token it can't verify and for an
        // Apple ID it won't link or create.
        if http.statusCode == 401 {
            throw .wrongApple
        }
        guard (200..<300).contains(http.statusCode) else {
            let message = (try? JSONDecoder().decode([String: String].self, from: data))?["message"]
            throw .other(message ?? "Couldn't sign in with Apple (\(http.statusCode)).")
        }
        forget()
        absorb(http)
        if !hasCookie {
            throw .other("Signed in, but no session came back.")
        }
        Keychain.set(StoreKey.signInProvider, "apple")
    }

    /// Percent-encode a query value strictly: Google's URL is full of & and =.
    private static func escape(_ value: String) -> String
    {
        let safe = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        return value.addingPercentEncoding(withAllowedCharacters: safe) ?? value
    }

    static func signIn(email: String, password: String) async throws(SignInError)
    {
        var request = URLRequest(url: Config.apiBase.appending(path: "api/auth/sign-in/email"))
        request.httpMethod = "POST"
        request.timeoutInterval = 15
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(Config.origin, forHTTPHeaderField: "Origin")
        request.httpBody = try? JSONEncoder().encode(["email": email, "password": password])
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await API.session.data(for: request)
        } catch {
            throw .offline
        }
        guard let http = response as? HTTPURLResponse else {
            throw .offline
        }
        if http.statusCode == 401 {
            throw .wrongPassword
        }
        guard (200..<300).contains(http.statusCode) else {
            let message = (try? JSONDecoder().decode([String: String].self, from: data))?["message"]
            throw .other(message ?? "Couldn't sign in (\(http.statusCode)).")
        }
        forget()
        absorb(http)
        if !hasCookie {
            throw .other("Signed in, but no session came back.")
        }
        Keychain.set(StoreKey.signInProvider, "email")
    }

    static func signUp(email: String, password: String, name: String) async throws(SignInError)
    {
        var request = URLRequest(url: Config.apiBase.appending(path: "api/auth/sign-up/email"))
        request.httpMethod = "POST"
        request.timeoutInterval = 15
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(Config.origin, forHTTPHeaderField: "Origin")
        request.httpBody = try? JSONEncoder().encode([
            "email": email,
            "password": password,
            "name": name,
        ])
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await API.session.data(for: request)
        } catch {
            throw .offline
        }
        guard let http = response as? HTTPURLResponse else {
            throw .offline
        }
        guard (200..<300).contains(http.statusCode) else {
            let parsed = try? JSONDecoder().decode(ApiErrorBody.self, from: data)
            let body = try? JSONDecoder().decode([String: String].self, from: data)
            if http.statusCode == 409 || (parsed?.error.code ?? body?["code"])?.contains("ALREADY_EXISTS") == true {
                throw .accountExists
            }
            let message = parsed?.error.message
                ?? body?["message"]
            throw .other(message ?? "Couldn't create your account (\(http.statusCode)).")
        }
        forget()
        absorb(http)
        if !hasCookie {
            throw .other("Account created, but no session came back.")
        }
        Keychain.set(StoreKey.signInProvider, "email")
    }

    /// Best effort on the server; always forgets locally.
    static func signOut() async
    {
        var request = URLRequest(url: Config.apiBase.appending(path: "api/auth/sign-out"))
        request.httpMethod = "POST"
        request.timeoutInterval = 10
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(Config.origin, forHTTPHeaderField: "Origin")
        if let cookie = cookieHeader {
            request.setValue(cookie, forHTTPHeaderField: "Cookie")
        }
        request.httpBody = Data("{}".utf8)
        _ = try? await API.session.data(for: request)
        forget()
        PurchasesService.logOut()
        Keychain.delete(StoreKey.onboardingSkipped)
        Keychain.delete(StoreKey.signInProvider)
    }
}
