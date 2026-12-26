import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    @StateObject private var bars = AtelierSystemBars.shared

    var body: some Scene {
        WindowGroup {
            ZStack {
                // Around the notch and the home indicator: the colours of the page's own edges.
                VStack(spacing: 0) {
                    Color(bars.status)
                    Color(bars.navigation)
                }
                .ignoresSafeArea()
                CapacitorView()
            }
            .preferredColorScheme(bars.isDark ? .dark : .light)
            .onOpenURL { url in
                SceneDelegateProxy.shared.handle(openURL: url)
            }
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                SceneDelegateProxy.shared.handle(userActivity: activity)
            }
        }
    }
}
