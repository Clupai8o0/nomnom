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
    case plus
    case soon
    case consent(ConsentAfter)
    /// The 6-digit email code, opened from Settings (sign-up shows it before home).
    case confirmEmail

    /// The camera flow fades in over the stack instead of sliding, like the
    /// Expo app (snap is a full-screen modal; meal and weigh fade).
    var fades: Bool
    {
        switch self {
        case .snap, .meal, .weigh:
            return true
        case .edit, .settings, .onboarding, .plus, .soon, .consent, .confirmEmail:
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
    var signedIn: Bool = Session.hasCookie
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
        PurchasesService.logOut()
        holding = false
        cover = nil
        path.removeAll()
        signedIn = false
    }

    /// Ask for AI consent first when this device hasn't answered yet.
    func openSnap(_ mode: SnapMode)
    {
        if AiConsent.needsPrompt {
            push(.consent(.snap(mode)))
        } else {
            push(.snap(mode))
        }
    }

    func openMeal(_ source: MealSource)
    {
        if AiConsent.needsPrompt {
            switch source {
            case .photo(let url):
                push(.consent(.mealPhoto(url)))
            case .describe:
                push(.consent(.mealDescribe))
            }
            return
        }
        push(.meal(source))
    }

    func openWeigh(photo: URL?)
    {
        if photo != nil, AiConsent.needsPrompt {
            push(.consent(.weighPhoto(photo!)))
            return
        }
        if photo != nil, AiConsent.value != true {
            push(.weigh(photo: nil))
            return
        }
        push(.weigh(photo: photo))
    }

    func replaceMeal(_ source: MealSource)
    {
        if AiConsent.needsPrompt {
            switch source {
            case .photo(let url):
                replace(.consent(.mealPhoto(url)))
            case .describe:
                replace(.consent(.mealDescribe))
            }
            return
        }
        replace(.meal(source))
    }

    func replaceWeigh(photo: URL?)
    {
        if photo != nil, AiConsent.needsPrompt {
            replace(.consent(.weighPhoto(photo!)))
            return
        }
        if photo != nil, AiConsent.value != true {
            replace(.weigh(photo: nil))
            return
        }
        replace(.weigh(photo: photo))
    }

    /// Continue after the user answered the consent prompt.
    func continueAfterConsent(_ after: ConsentAfter)
    {
        if case .consent = path.last {
            path.removeLast()
        }
        switch after {
        case .home:
            break
        case .snap(let mode):
            // "Not now, I'll type numbers" means typing, so skip the camera this once.
            if AiConsent.value == false {
                switch mode {
                case .meal:
                    push(.meal(.describe))
                case .scale:
                    push(.weigh(photo: nil))
                }
            } else {
                push(.snap(mode))
            }
        case .mealPhoto(let url):
            if cover != nil {
                replace(.meal(.photo(url)))
            } else {
                push(.meal(.photo(url)))
            }
        case .mealDescribe:
            if cover != nil {
                replace(.meal(.describe))
            } else {
                push(.meal(.describe))
            }
        case .weighPhoto(let url):
            if cover != nil {
                replace(.weigh(photo: url))
            } else {
                push(.weigh(photo: url))
            }
        case .settingsOnly:
            break
        }
    }

    func didSignIn()
    {
        epoch += 1
        cover = nil
        path.removeAll()
        signedIn = true
    }
}
