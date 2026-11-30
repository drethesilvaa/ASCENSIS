import ExpoModulesCore

/// Installs the workout-mirroring handler as early as possible: when the athlete
/// starts a workout on the watch, iOS may launch this app in the background only
/// to hand it the mirrored session.
public class AscensisWatchAppDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    WatchSessionCenter.shared.install()
    return true
  }
}
