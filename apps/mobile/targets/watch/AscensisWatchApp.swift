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
        #if DEBUG
        .onAppear {
          if let mode = UserDefaults.standard.string(forKey: "AscensisDemo") { workout.loadDemo(mode) }
        }
        #endif
    }
  }
}

final class AppDelegate: NSObject, WKApplicationDelegate {
  /// The iPhone started a workout (`HKHealthStore.startWatchApp`): begin it here.
  func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
    Task { @MainActor in await WorkoutManager.shared.start(workoutConfiguration) }
  }

  /// The app was relaunched while a workout was running: pick it back up.
  func handleActiveWorkoutRecovery() {
    Task { @MainActor in await WorkoutManager.shared.recover() }
  }
}
