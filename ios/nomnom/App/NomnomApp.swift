import SwiftUI

@main
struct NomnomApp: App
{
    @State private var router = Router()
    @State private var store = AppStore()
    @AppStorage("nomnom_theme") private var theme = ThemeChoice.system.rawValue

    init()
    {
        PurchasesService.configure()
    }

    var body: some Scene {
        WindowGroup {
            Themed {
                RootView()
            }
            .environment(router)
            .environment(store)
            .preferredColorScheme(ThemeChoice(rawValue: theme)?.scheme)
        }
    }
}
