import Foundation
import RevenueCat

/// RevenueCat wrapper. No SDK calls when `NOMNOM_RC_KEY` is empty.
@MainActor
enum PurchasesService
{
    private static let entitlementId = "plus"

    static var isEnabled: Bool
    {
        !revenueCatKey.isEmpty
    }

    static var revenueCatKey: String
    {
        let raw = Bundle.main.object(forInfoDictionaryKey: "NOMNOM_RC_KEY") as? String ?? ""
        return raw.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func configure()
    {
        guard isEnabled else {
            return
        }
        Purchases.logLevel = .warn
        Purchases.configure(withAPIKey: revenueCatKey)
    }

    /// The account RevenueCat is logged in as. The server grants Plus to this id,
    /// so a purchase must run as the signed-in account.
    private static var current: String?
    /// Bumps on sign-out, so a log-in still in flight for the old account is undone.
    private static var generation = 0

    /// Idempotent. Throws when RevenueCat can't switch to this account, or the
    /// account signed out while it was switching.
    static func logIn(userId: String) async throws
    {
        guard isEnabled, current != userId else {
            return
        }
        let mine = generation
        _ = try await Purchases.shared.logIn(userId)
        guard mine == generation else {
            _ = try? await Purchases.shared.logOut()
            throw PurchaseError.signedOut
        }
        current = userId
    }

    static func logOut()
    {
        guard isEnabled else {
            return
        }
        generation += 1
        current = nil
        Purchases.shared.logOut { _, _ in }
    }

    struct PlanOffer: Identifiable
    {
        var id: String
        var label: String
        var price: String
        var detail: String
        var badge: String?
        var package: Package
    }

    static func loadOffers() async throws -> [PlanOffer]
    {
        guard isEnabled else {
            return []
        }
        let offerings = try await Purchases.shared.offerings()
        guard let current = offerings.current else {
            return []
        }
        var out: [PlanOffer] = []
        if let monthly = current.monthly {
            out.append(PlanOffer(
                id: "monthly",
                label: "Monthly",
                price: monthly.storeProduct.localizedPriceString,
                detail: "a month",
                badge: nil,
                package: monthly
            ))
        }
        if let annual = current.annual {
            let perMonth = annual.storeProduct.localizedPricePerMonth
            out.append(PlanOffer(
                id: "annual",
                label: "Yearly",
                price: annual.storeProduct.localizedPriceString,
                detail: perMonth.map { "\($0) a month" } ?? "a year",
                badge: nil,
                package: annual
            ))
        }
        return out
    }

    static func purchase(_ package: Package, userId: String) async throws
    {
        guard isEnabled else {
            return
        }
        try await logIn(userId: userId)
        let result = try await Purchases.shared.purchase(package: package)
        if result.userCancelled {
            throw PurchaseError.cancelled
        }
    }

    static func restore(userId: String) async throws
    {
        guard isEnabled else {
            return
        }
        try await logIn(userId: userId)
        _ = try await Purchases.shared.restorePurchases()
    }

    enum PurchaseError: Error
    {
        case cancelled
        case signedOut
    }
}