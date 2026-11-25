import Foundation

/// The app's whole client state: the last `today` the server sent, and a
/// reward waiting to be played on home. Kept tiny on purpose: the server is
/// the source of truth and `today` is one call.
@Observable
final class AppStore
{
    private(set) var today: TodayView?
    private(set) var me: MeView?
    var reward: Reward?
    /// Bumps on each `celebrate`, so reward UI and haptics key off identity not value equality.
    private(set) var rewardSequence = 0
    private var rewardDismissTask: Task<Void, Never>?
    /// Bumps whenever a photo is filed, so rows re-read their thumbnail.
    private(set) var photoVersion = 0

    // A refresh writes unless a newer one already has, so a failed newer refresh
    // can't hide an older good answer. Sign-out bumps `epoch` so nothing in
    // flight lands after it. A local fold (celebrate, edit, remove) also counts
    // as written, so a refresh sent before it can't put the old day back.
    private var latest = 0
    private var written = 0
    private var latestMe = 0
    private var writtenMe = 0
    private(set) var epoch = 0

    /// Whether home should still check for a missing profile this sign-in.
    private var onboardingChecked = false
    private var onboardingChecking: Int?

    @discardableResult
    func refreshToday() async throws(ApiFailure) -> TodayView
    {
        latest += 1
        let mine = latest
        let myEpoch = epoch
        let fresh = try await API.today()
        if mine > written && myEpoch == epoch {
            written = mine
            today = fresh
        }
        return fresh
    }

    @discardableResult
    func refreshMe() async throws(ApiFailure) -> MeView
    {
        latestMe += 1
        let mine = latestMe
        let myEpoch = epoch
        let fresh = try await API.me()
        if mine > writtenMe && myEpoch == epoch {
            writtenMe = mine
            me = fresh
            // Only for the account still signed in: a late answer for the old
            // one must not log RevenueCat back into it. Purchase and restore
            // log in again and stop if this failed.
            Task {
                guard self.sameSession(myEpoch) else {
                    return
                }
                try? await PurchasesService.logIn(userId: fresh.user.id)
            }
        }
        return fresh
    }

    func applyMe(_ view: MeView)
    {
        writtenMe = latestMe
        me = view
    }

    /// After a log: play the reward and fold the log into today at once, so home
    /// is already right when you land on it. The refresh after only confirms.
    func celebrate(_ reward: Reward, meal: Meal? = nil, weighIn: WeighIn? = nil)
    {
        if var t = today {
            t.progress = reward.progress
            if let meal, meal.localDate == t.date, !t.meals.contains(where: { $0.id == meal.id }) {
                t.meals.insert(meal, at: 0)
                t.kcal += meal.kcal
            }
            if let weighIn, weighIn.localDate == t.date {
                t.weighIn = weighIn
            }
            today = t
            written = latest
        }
        rewardDismissTask?.cancel()
        rewardSequence += 1
        self.reward = reward
        if !reward.leveledUp {
            let seq = rewardSequence
            rewardDismissTask = Task { @MainActor in
                try? await Task.sleep(for: .seconds(2.6))
                guard !Task.isCancelled, rewardSequence == seq, self.reward != nil else {
                    return
                }
                rewardShown()
            }
        }
    }

    /// An edit the server confirmed, shown at once; the refresh after reconciles XP.
    func mealChanged(_ meal: Meal)
    {
        guard var t = today, let i = t.meals.firstIndex(where: { $0.id == meal.id }) else {
            return
        }
        t.kcal += meal.kcal - t.meals[i].kcal
        t.meals[i] = meal
        today = t
        written = latest
    }

    func mealRemoved(id: String)
    {
        guard var t = today, let i = t.meals.firstIndex(where: { $0.id == id }) else {
            return
        }
        t.kcal -= t.meals[i].kcal
        t.meals.remove(at: i)
        today = t
        written = latest
    }

    func rewardShown()
    {
        rewardDismissTask?.cancel()
        rewardDismissTask = nil
        reward = nil
    }

    func photoFiled()
    {
        photoVersion += 1
    }

    /// A token for this sign-in when the first-run check should run, else nil.
    func beginOnboardingCheck() -> Int?
    {
        guard !onboardingChecked, onboardingChecking != epoch else {
            return nil
        }
        onboardingChecking = epoch
        return epoch
    }

    /// `done` true when the check finished (either way); false to retry next load.
    func endOnboardingCheck(_ token: Int, done: Bool)
    {
        if done && token == epoch {
            onboardingChecked = true
        }
        if onboardingChecking == token {
            onboardingChecking = nil
        }
    }

    func sameSession(_ token: Int) -> Bool
    {
        token == epoch
    }

    func signedOut()
    {
        epoch += 1
        onboardingChecked = false
        onboardingChecking = nil
        rewardDismissTask?.cancel()
        rewardDismissTask = nil
        today = nil
        me = nil
        reward = nil
    }
}
