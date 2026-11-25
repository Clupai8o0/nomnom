import Foundation

/// A failed call. `status == 0` means no answer (offline or too slow): the
/// request may still have landed, so a log must be retried with the same values.
struct ApiFailure: Error, LocalizedError
{
    let status: Int
    let code: String
    let message: String

    var errorDescription: String? { message }
    /// The reply came back after the session it was sent with was dropped.
    var stale = false

    /// Only a 401 for the current session signs you out; a late one from a
    /// session you already left must not drop the new one.
    var isUnauthorized: Bool { status == 401 && !stale }

    /// The server said no for sure. Only then may the next try send different values.
    var rejectedForSure: Bool { status >= 400 && status < 500 && status != 408 && status != 429 }
}

/// The typed door to /api/v1.
enum API
{
    /// Cookies are ours to send by hand (Session), never the system jar's.
    static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }()

    private struct Empty: Encodable {}

    /// Photo reads wait on Claude; everything else should be quick.
    private static func deadline(_ path: String) -> TimeInterval
    {
        path.hasSuffix("/analyze") || path.hasSuffix("/read") ? 60 : 15
    }

    private static func call<T: Decodable>(_ method: String, _ path: String, _ body: (any Encodable)? = nil) async throws(ApiFailure) -> T
    {
        let generation = Session.generation
        var request = URLRequest(url: Config.apiBase.appending(path: "api/v1" + path))
        request.httpMethod = method
        request.timeoutInterval = deadline(path)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(TimeZone.current.identifier, forHTTPHeaderField: "X-Timezone")
        request.setValue(Config.origin, forHTTPHeaderField: "Origin")
        if let cookie = Session.cookieHeader {
            request.setValue(cookie, forHTTPHeaderField: "Cookie")
        }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try? JSONEncoder().encode(body)
        }

        let limitNs = UInt64(deadline(path) * 1_000_000_000)
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await withThrowingTaskGroup(of: (Data, URLResponse).self) { group in
                group.addTask {
                    try await session.data(for: request)
                }
                group.addTask {
                    try await Task.sleep(nanoseconds: limitNs)
                    throw ApiFailure(status: 0, code: "OFFLINE", message: "nomnom is taking too long. Try again.")
                }
                guard let first = try await group.next() else {
                    throw ApiFailure(status: 0, code: "OFFLINE", message: "Can't reach nomnom. Check your connection.")
                }
                group.cancelAll()
                return first
            }
        } catch let failure as ApiFailure {
            throw failure
        } catch let error as URLError where error.code == .timedOut {
            throw ApiFailure(status: 0, code: "OFFLINE", message: "nomnom is taking too long. Try again.")
        } catch {
            throw ApiFailure(status: 0, code: "OFFLINE", message: "Can't reach nomnom. Check your connection.")
        }
        guard let http = response as? HTTPURLResponse else {
            throw ApiFailure(status: 0, code: "OFFLINE", message: "Can't reach nomnom. Check your connection.")
        }
        let stale = generation != Session.generation
        if !stale {
            Session.absorb(http)
        }

        guard (200..<300).contains(http.statusCode) else {
            let parsed = try? JSONDecoder().decode(ApiErrorBody.self, from: data)
            var failure = ApiFailure(
                status: http.statusCode,
                code: parsed?.error.code ?? "UNKNOWN",
                message: parsed?.error.message ?? "Something went wrong (\(http.statusCode))."
            )
            failure.stale = stale
            throw failure
        }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw ApiFailure(status: http.statusCode, code: "BAD_RESPONSE", message: "nomnom sent something this app can't read. Update the app.")
        }
    }

    static func today() async throws(ApiFailure) -> TodayView { try await call("GET", "/today") }
    static func analyzeMeal(_ req: AnalyzeMealRequest) async throws(ApiFailure) -> MealDraft { try await call("POST", "/meals/analyze", req) }
    static func logMeal(_ req: LogMealRequest) async throws(ApiFailure) -> LogMealResponse { try await call("POST", "/meals", req) }
    static func updateMeal(id: String, _ req: UpdateMealRequest) async throws(ApiFailure) -> Meal { try await call("PATCH", "/meals/\(id)", req) }
    static func deleteMeal(id: String) async throws(ApiFailure) { let _: OkResponse = try await call("DELETE", "/meals/\(id)") }
    static func readWeight(_ photo: PhotoInput) async throws(ApiFailure) -> WeightReading { try await call("POST", "/weight/read", photo) }
    static func logWeight(_ req: LogWeightRequest) async throws(ApiFailure) -> LogWeightResponse { try await call("POST", "/weight", req) }
    static func setTarget(_ req: SetTargetRequest) async throws(ApiFailure) -> TargetResponse { try await call("PUT", "/target", req) }
    static func profile() async throws(ApiFailure) -> ProfileView { try await call("GET", "/profile") }
    static func saveProfile(_ req: SaveProfileRequest) async throws(ApiFailure) -> ProfileView { try await call("PUT", "/profile", req) }
    static func suggest(_ about: AboutYou) async throws(ApiFailure) -> TargetOptions { try await call("POST", "/profile/suggest", about) }
    static func me() async throws(ApiFailure) -> MeView { try await call("GET", "/me") }
    static func deleteAccount() async throws(ApiFailure) { let _: OkResponse = try await call("DELETE", "/account", DeleteAccountRequest(confirm: "DELETE")) }
    static func waitlist() async throws(ApiFailure) -> WaitlistView { try await call("GET", "/waitlist") }
    static func joinWaitlist(_ feature: String) async throws(ApiFailure) -> WaitlistView {
        try await call("POST", "/waitlist", JoinWaitlistRequest(feature: feature))
    }
    static func appleToken(authorizationCode: String) async throws(ApiFailure) -> AppleTokenResponse {
        try await call("POST", "/apple/token", AppleTokenRequest(authorizationCode: authorizationCode))
    }
    static func sendEmailCode() async throws(ApiFailure) -> EmailCodeSent { try await call("POST", "/email/code") }
    static func confirmEmail(_ req: ConfirmEmailRequest) async throws(ApiFailure) -> ConfirmEmailResponse {
        try await call("POST", "/email/confirm", req)
    }

    /// Unique enough to make a retried tap log once.
    static func requestId() -> String
    {
        UUID().uuidString.lowercased()
    }

    /// ISO 8601 with the phone's own offset, which is what the 4am rollover needs.
    static func nowWithOffset(_ date: Date = Date()) -> String
    {
        let f = ISO8601DateFormatter()
        f.timeZone = .current
        f.formatOptions = [.withInternetDateTime]
        return f.string(from: date)
    }

    /// Parse a server timestamp (with or without fractional seconds).
    static func date(from iso: String) -> Date?
    {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) {
            return d
        }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso)
    }
}
