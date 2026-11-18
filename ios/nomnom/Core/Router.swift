import SwiftUI

enum SnapMode: Hashable
{
    case meal
    case scale
}

/// Where the meal screen's estimate comes from.
enum MealSource: Hashable
{
    /// A photo file on disk (already downscaled by Photos.prepare).
    case photo(URL)
    /// No photo: estimate from a typed description.
    case describe
}

/// Every screen above home. Home is the stack's root; sign-in replaces the whole stack.
enum Route: Hashable
{
    case snap(SnapMode)
    case meal(MealSource)
    /// `photo` nil means type the weight by hand.
    case weigh(photo: URL?)
    case edit(mealId: String)
    case settings
    case onboarding(editing: Bool)

    /// The camera flow fades in over the stack instead of sliding, like the
    /// Expo app (snap is a full-screen modal; meal and weigh fade).
    var fades: Bool
    {
        switch self {
        case .snap, .meal, .weigh:
            return true
        case .edit, .settings, .onboarding:
            return false
        }
    }
}

/// One navigation stack, driven from anywhere. Mirrors expo-router's push /
/// replace / back so the screens port one-to-one.
@Observable
final class Router
{
    var path: [Route] = []
    /// The one fading screen on top of the stack (snap, meal or weigh), if any.
    var cover: Route?
    var signedIn: Bool = Session.hasCookie || Router.devSignedIn

    /// Debug builds only: launch with `-nomnomDevSignedIn YES` to skip sign-in
    /// against a local server started with NOMNOM_DEV_ACTOR=1.
    private static var devSignedIn: Bool {
        #if DEBUG
        UserDefaults.standard.bool(forKey: "nomnomDevSignedIn")
        #else
        false
        #endif
    }
    /// True while a screen is saving: the swipe-back gesture is off, so a save
    /// that ends after you left can't navigate from the wrong screen.
    var holding: Bool = false
    /// Bumped on every sign-in. A request started before it that comes back 401
    /// belongs to the old session and must not sign the new one out.
    private(set) var epoch = 0

    func push(_ route: Route)
    {
        if route.fades {
            cover = route
        } else {
            path.append(route)
        }
    }

    /// Swap the top screen (e.g. snap → meal), so back skips the camera.
    func replace(_ route: Route)
    {
        if route.fades {
            cover = route
        } else if cover != nil {
            cover = nil
            path.append(route)
        } else if path.isEmpty {
            path.append(route)
        } else {
            path[path.count - 1] = route
        }
    }

    func back()
    {
        if cover != nil {
            cover = nil
        } else if !path.isEmpty {
            path.removeLast()
        }
    }

    func home()
    {
        cover = nil
        path.removeAll()
    }

    /// A 401 anywhere, or sign-out: drop the session and the stack.
    func toSignIn()
    {
        Session.forget()
        holding = false
        cover = nil
        path.removeAll()
        signedIn = false
    }

    func didSignIn()
    {
        epoch += 1
        cover = nil
        path.removeAll()
        signedIn = true
    }
}
