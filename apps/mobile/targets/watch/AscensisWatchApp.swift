import HealthKit
import SwiftUI
import WatchKit

@main
struct AscensisWatchApp: App {
  @WKApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
  @StateObject private var workout = WorkoutManager.shared

  var body: some Scene {
    WindowGroup {
      RootView()
        .environmentObject(workout)
        .environmentObject(RouteStore.shared)
        #if DEBUG
        .onAppear {
          if let mode = UserDefaults.standard.string(forKey: "AscensisDemo") { workout.loadDemo(mode) }
        }
        #endif
    }
  }
}

final class AppDelegate: NSObject, WKApplicationDelegate {
  /// Saved routes arrive from the iPhone over WatchConnectivity; listen from launch.
  func applicationDidFinishLaunching() {
    Task { @MainActor in
      RouteStore.shared.activate()
      #if DEBUG
      if UserDefaults.standard.bool(forKey: "AscensisDemoRoute") || UserDefaults.standard.string(forKey: "AscensisDemo") == "routes" { RouteStore.shared.loadDemo() }
      #endif
    }
  }

  /// The iPhone started a workout (`HKHealthStore.startWatchApp`): begin it here.
  func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
    Task { @MainActor in await WorkoutManager.shared.start(workoutConfiguration) }
  }

  /// The app was relaunched while a workout was running: pick it back up.
  func handleActiveWorkoutRecovery() {
    Task { @MainActor in await WorkoutManager.shared.recover() }
  }
}
