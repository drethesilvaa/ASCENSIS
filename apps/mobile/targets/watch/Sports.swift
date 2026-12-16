import HealthKit

/// The sports the watch can record. `typeKey` is an Ascensis activity type key
/// (packages/engine/src/config/activities.ts) and `activityType` one of that
/// type's `healthKitTypes`, so a saved workout imports back as the same type.
/// Kept in step with the engine by apps/mobile/test/watch-sports.test.ts.
struct WatchSport: Identifiable, Hashable {
  let typeKey: String
  let name: String
  let symbol: String
  let activityType: HKWorkoutActivityType
  /// Outdoor sessions of this sport record a GPS route and distance.
  let tracksDistance: Bool
  /// Field sports (football, rugby): indoors they record like any gym sport, outdoors with GPS and distance.
  var outdoorTracking: Bool = false
  var hasOutdoorChoice: Bool { tracksDistance || outdoorTracking }

  var id: String { typeKey }

  static let all: [WatchSport] = [
    WatchSport(typeKey: "running", name: "Running", symbol: "figure.run", activityType: .running, tracksDistance: true),
    WatchSport(typeKey: "walking", name: "Walking", symbol: "figure.walk", activityType: .walking, tracksDistance: true),
    WatchSport(typeKey: "cycling", name: "Cycling", symbol: "figure.outdoor.cycle", activityType: .cycling, tracksDistance: true),
    WatchSport(typeKey: "football", name: "Football", symbol: "figure.soccer", activityType: .soccer, tracksDistance: false, outdoorTracking: true),
    WatchSport(typeKey: "basketball", name: "Basketball", symbol: "figure.basketball", activityType: .basketball, tracksDistance: false),
    WatchSport(typeKey: "strength_training", name: "Strength training", symbol: "dumbbell", activityType: .traditionalStrengthTraining, tracksDistance: false),
    WatchSport(typeKey: "hiit", name: "HIIT / circuits", symbol: "figure.highintensity.intervaltraining", activityType: .highIntensityIntervalTraining, tracksDistance: false),
    WatchSport(typeKey: "tennis", name: "Tennis", symbol: "figure.tennis", activityType: .tennis, tracksDistance: false),
    WatchSport(typeKey: "padel", name: "Padel", symbol: "figure.racquetball", activityType: .paddleSports, tracksDistance: false),
    WatchSport(typeKey: "bjj", name: "Brazilian Jiu-Jitsu", symbol: "figure.martial.arts", activityType: .martialArts, tracksDistance: false),
    WatchSport(typeKey: "martial_arts", name: "Striking", symbol: "figure.boxing", activityType: .boxing, tracksDistance: false),
    WatchSport(typeKey: "volleyball", name: "Volleyball", symbol: "figure.volleyball", activityType: .volleyball, tracksDistance: false),
    WatchSport(typeKey: "rugby", name: "Rugby", symbol: "figure.rugby", activityType: .rugby, tracksDistance: false, outdoorTracking: true),
    WatchSport(typeKey: "handball", name: "Handball", symbol: "figure.handball", activityType: .handball, tracksDistance: false),
    WatchSport(typeKey: "rowing", name: "Rowing", symbol: "figure.rower", activityType: .rowing, tracksDistance: false),
    WatchSport(typeKey: "climbing", name: "Climbing", symbol: "figure.climbing", activityType: .climbing, tracksDistance: false),
    WatchSport(typeKey: "yoga", name: "Yoga / pilates", symbol: "figure.yoga", activityType: .yoga, tracksDistance: false),
    WatchSport(typeKey: "mobility", name: "Mobility", symbol: "figure.flexibility", activityType: .flexibility, tracksDistance: false),
    WatchSport(typeKey: "core_training", name: "Core training", symbol: "figure.core.training", activityType: .coreTraining, tracksDistance: false),
    WatchSport(typeKey: "other_sport", name: "Other sport", symbol: "figure.mixed.cardio", activityType: .other, tracksDistance: false),
  ]

  /// Sports that start with 3 · 2 · 1, the same list as the engine's COUNTDOWN_ACTIVITY_TYPES
  /// (checked by apps/mobile/test/watch-sports.test.ts). The others start straight away.
  static let countdownTypeKeys: Set<String> = ["running", "cycling", "rowing", "hiit"]
  var countsDown: Bool { Self.countdownTypeKeys.contains(typeKey) }

  static func forTypeKey(_ key: String) -> WatchSport? { all.first { $0.typeKey == key } }

  /// A session the iPhone started arrives as a bare HealthKit configuration.
  static func forActivityType(_ type: HKWorkoutActivityType) -> WatchSport {
    all.first { $0.activityType == type } ?? all.last!
  }
}

/// Metadata key that tells the iPhone import which Ascensis type a workout is.
let ascensisTypeKeyMetadata = "AscensisTypeKey"

/// The athlete's recent sports, newest first, so the ring opens on what they actually do.
///
/// The iPhone sends the list from the athlete's log (in the application context), and
/// a sport started here moves to the front at once, so it works without the phone too.
@MainActor
final class RecentSports: ObservableObject {
  static let shared = RecentSports()
  private static let key = "AscensisRecentSports"
  private static let limit = 12

  @Published private(set) var keys: [String] = UserDefaults.standard.stringArray(forKey: key) ?? []

  /// The phone's list replaces ours: it already includes what was recorded here.
  func received(_ keys: [String]) {
    var seen = Set<String>()
    save(keys.filter { seen.insert($0).inserted })
  }

  /// A sport started on the watch goes to the front.
  func used(_ typeKey: String) { save([typeKey] + keys.filter { $0 != typeKey }) }

  /// Recent sports first, newest first, then the rest in their usual order.
  func ordered(_ all: [WatchSport]) -> [WatchSport] {
    let first = keys.compactMap { key in all.first { $0.typeKey == key } }
    return first + all.filter { !first.contains($0) }
  }

  private func save(_ list: [String]) {
    let trimmed = Array(list.prefix(Self.limit))
    guard trimmed != keys else { return }
    keys = trimmed
    UserDefaults.standard.set(trimmed, forKey: Self.key)
  }
}
