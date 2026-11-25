import SwiftUI
import UIKit

/// Signed out: sign-in. Signed in: one stack with home at the root.
struct RootView: View
{
    @Environment(Router.self) private var router
    @Environment(\.palette) private var p
    @Environment(\.scenePhase) private var phase

    var body: some View {
        @Bindable var router = router
        ZStack {
            p.ground.ignoresSafeArea()
            if router.signedIn {
                NavigationStack(path: $router.path) {
                    HomeView()
                        .navigationDestination(for: Route.self) { route in
                            screen(for: route)
                                .toolbar(.hidden, for: .navigationBar)
                        }
                        .toolbar(.hidden, for: .navigationBar)
                }
                .accessibilityHidden(router.cover != nil)
                if let cover = router.cover {
                    screen(for: cover)
                        .modifier(EdgeSwipeBack(enabled: cover != .snap(.meal) && cover != .snap(.scale)))
                        .id(cover)
                        .transition(.opacity)
                        .zIndex(1)
                }
            } else {
                SignInView()
                    .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.2), value: router.signedIn)
        .animation(.easeInOut(duration: 0.25), value: router.cover)
        .onAppear { NavigationSwipe.router = router }
        .onOpenURL { url in open(url) }
        // The share extension opens `nomnom://share`; if iOS blocked that, the
        // photo is picked up the next time the app comes forward.
        .onChange(of: phase, initial: true) { _, now in
            if now == .active {
                takeShared()
            }
        }
        .onChange(of: router.signedIn) { _, signedIn in
            if signedIn {
                takeShared()
            }
        }
        .onChange(of: router.holding) { _, holding in
            if !holding {
                takeShared()
            }
        }
    }

    /// A photo from the share sheet goes straight to the meal screen, as if
    /// picked in the camera. Left in the inbox while signed out or saving.
    private func takeShared()
    {
        guard router.signedIn, !router.holding, let photo = ShareInbox.take() else {
            return
        }
        router.home()
        router.openMeal(.photo(photo))
    }

    /// `nomnom://settings`, `nomnom://snap?mode=scale`, `nomnom://edit/<id>`,
    /// `nomnom://share` (the share extension), and the path form
    /// (`nomnom:///settings`), like the Expo app's routes.
    /// Ignored while signed out or while a screen saves.
    private func open(_ url: URL)
    {
        guard url.scheme?.lowercased() == "nomnom", router.signedIn, !router.holding else {
            return
        }
        let parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
        let mode = parts?.queryItems?.first { $0.name == "mode" }?.value
        // Host and path together, so `nomnom://edit/x` and `nomnom:///edit/x` match.
        let segments = ([url.host(percentEncoded: false) ?? ""] + url.pathComponents)
            .filter { !$0.isEmpty && $0 != "/" }
        let route: Route?
        switch (segments.first ?? "", segments.count) {
        case ("", _), ("home", 1), ("index", 1):
            route = nil
        case ("settings", 1):
            route = .settings
        case ("snap", 1):
            router.home()
            router.openSnap(mode == "scale" ? .scale : .meal)
            return
        case ("onboarding", 1):
            route = .onboarding(editing: mode == "edit")
        case ("share", 1):
            takeShared()
            return
        case ("edit", 2):
            route = .edit(mealId: segments[1])
        case ("plus", 1):
            route = .plus
        case ("soon", 1):
            route = .soon
        default:
            return
        }
        router.home()
        if let route {
            router.push(route)
        }
    }

    @ViewBuilder
    private func screen(for route: Route) -> some View
    {
        switch route {
        case .snap(let mode):
            SnapView(mode: mode)
        case .meal(let source):
            MealView(source: source)
        case .weigh(let photo):
            WeighView(photo: photo)
        case .edit(let id):
            EditMealView(mealId: id)
        case .settings:
            SettingsView()
        case .onboarding(let editing):
            OnboardingView(editing: editing)
        case .plus:
            PlusView()
        case .soon:
            SoonView()
        case .consent(let after):
            ConsentView(after: after)
        case .confirmEmail:
            ConfirmEmailView { router.back() }
        }
    }
}

/// Meal and weigh fade in over the stack, so they lose the system edge swipe.
/// This puts it back: drag from the left edge to go back, unless the screen
/// holds itself in place to save. The camera is a full-screen modal, no swipe.
private struct EdgeSwipeBack: ViewModifier
{
    let enabled: Bool
    @Environment(Router.self) private var router
    @State private var dx: CGFloat = 0

    func body(content: Content) -> some View
    {
        content
            .offset(x: dx)
            .overlay(alignment: .leading) {
                if enabled {
                    Color.clear
                        .frame(width: 22)
                        .contentShape(Rectangle())
                        .gesture(drag)
                        .ignoresSafeArea()
                }
            }
    }

    private var drag: some Gesture {
        DragGesture(minimumDistance: 8, coordinateSpace: .global)
            .onChanged { value in
                if !router.holding {
                    dx = max(0, value.translation.width)
                }
            }
            .onEnded { value in
                let far = value.translation.width > 110 || value.predictedEndTranslation.width > 260
                if far && !router.holding {
                    router.back()
                } else {
                    withAnimation(.spring(response: 0.3, dampingFraction: 0.85)) {
                        dx = 0
                    }
                }
            }
    }
}

/// The bar is hidden on every screen (each draws its own back button), which
/// would also switch off the edge swipe. This keeps the swipe, except while a
/// screen holds itself in place to save.
enum NavigationSwipe
{
    static weak var router: Router?
}

extension UINavigationController: @retroactive UIGestureRecognizerDelegate
{
    override open func viewDidLoad()
    {
        super.viewDidLoad()
        interactivePopGestureRecognizer?.delegate = self
    }

    public func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool
    {
        guard let router = NavigationSwipe.router else {
            return viewControllers.count > 1
        }
        return viewControllers.count > 1 && !router.holding && router.cover == nil
    }
}
