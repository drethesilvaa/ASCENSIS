import CoreLocation
import Foundation
import HealthKit
import WatchKit

/// What the watch shows once a workout is saved.
struct WorkoutSummary {
  let sport: WatchSport
  let durationSec: TimeInterval
  let distanceM: Double
  let averageHeartRate: Double?
  let energyKcal: Double
  let saved: Bool
  var elevationGainM: Double? = nil
  /// Set when the workout followed a saved route.
  var routeName: String? = nil
  var routeCompleted = false
  /// The route's best time before this workout (to show a new best).
  var previousBestSec: Double? = nil
}

/// Runs one workout at a time on the watch.
///
/// The session is the source of truth: it is started here (from the list) or by the
/// iPhone (`HKHealthStore.startWatchApp`), mirrored to the iPhone so the phone app can
/// show it live and pause, resume or end it, and saved to Health when it ends. The
/// iPhone app then imports it like any other Health workout, tagged with its
/// Ascensis type so it comes back as the same sport.
@MainActor
final class WorkoutManager: NSObject, ObservableObject {
  static let shared = WorkoutManager()

  let healthStore = HKHealthStore()

  @Published private(set) var sport: WatchSport?
  @Published private(set) var state: HKWorkoutSessionState = .notStarted
  @Published private(set) var heartRate: Double = 0
  @Published private(set) var distanceM: Double = 0
  /// Distance is recorded: always for run, walk and ride; for field sports only outdoors.
  @Published private(set) var recordsDistance = false
  @Published private(set) var energyKcal: Double = 0
  @Published private(set) var startDate: Date?
  @Published var summary: WorkoutSummary?
  @Published var errorMessage: String?
  /** The route so far, thinned to stay light enough to draw. */
  @Published private(set) var route: [CLLocationCoordinate2D] = []
  /** Pace over the last 30 s, seconds per km; nil when standing still or without distance. */
  @Published private(set) var currentPaceSecPerKm: Double?
  /** For heart-rate zones: 220 − age from Health, else a common default. */
  @Published private(set) var maxHeartRate: Double = 190
  private var distanceHistory: [(at: Date, meters: Double)] = []

  // Following a saved route.
  @Published private(set) var plannedRoute: SavedRoute?
  @Published private(set) var plannedPoints: [CLLocationCoordinate2D] = []
  /// Metres covered along the planned route (by position, not by distance run).
  @Published private(set) var routeAlongM: Double = 0
  @Published private(set) var offRoute = false
  @Published private(set) var routeCompleted = false
  private var guide: RouteGuide?
  private var offFixes = 0
  private var onFixes = 0
  /// Climb so far from GPS altitude, metres (3 m hysteresis, like the phone).
  @Published private(set) var elevationGainM: Double = 0
  private var climbBase: Double?
  var routeRemainingM: Double? { guide.map { max(0, $0.totalM - routeAlongM) } }
  /// Length of the planned route as drawn (what progress is measured against).
  var routeTotalM: Double { guide?.totalM ?? 0 }

  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?
  private var routeBuilder: HKWorkoutRouteBuilder?
  private var routePoints = 0
  private let locationManager = CLLocationManager()
  private var lastSentAt = Date.distantPast
  /// Bumped on every new route point; the live route goes to the iPhone at most every 5 s when it changed.
  private var routeVersion = 0
  private var sentRouteVersion = 0
  private var routeSentAt = Date.distantPast
  private var finishing = false

  var isActive: Bool {
    #if DEBUG
    if session == nil, sport != nil, state == .running || state == .paused { return true }
    #endif
    return session != nil && state != .ended && state != .stopped
  }

  /// Active (unpaused) time so far.
  func elapsed(at date: Date = Date()) -> TimeInterval {
    #if DEBUG
    if builder == nil, let demoElapsed { return demoElapsed }
    #endif
    return builder?.elapsedTime(at: date) ?? 0
  }

  // MARK: authorization

  private var shareTypes: Set<HKSampleType> { [HKObjectType.workoutType(), HKSeriesType.workoutRoute()] }
  private var readTypes: Set<HKObjectType> {
    var types: Set<HKObjectType> = [HKObjectType.workoutType(), HKSeriesType.workoutRoute(), HKCharacteristicType(.dateOfBirth)]
    for id: HKQuantityTypeIdentifier in [.heartRate, .activeEnergyBurned, .distanceWalkingRunning, .distanceCycling] {
      if let t = HKQuantityType.quantityType(forIdentifier: id) { types.insert(t) }
    }
    return types
  }

  func requestAuthorization() async throws {
    try await healthStore.requestAuthorization(toShare: shareTypes, read: readTypes)
    if let parts = try? healthStore.dateOfBirthComponents(), let birth = Calendar.current.date(from: parts) {
      let age = Calendar.current.dateComponents([.year], from: birth, to: Date()).year ?? 0
      if (12...100).contains(age) { maxHeartRate = Double(220 - age) }
    }
  }

  /// Heart-rate zone 1–5 (50/60/70/80/90 % of max), 0 below zone 1.
  var heartRateZone: Int {
    guard heartRate > 0 else { return 0 }
    let share = heartRate / maxHeartRate
    return share >= 0.9 ? 5 : share >= 0.8 ? 4 : share >= 0.7 ? 3 : share >= 0.6 ? 2 : share >= 0.5 ? 1 : 0
  }

  /// Average pace so far, seconds per km.
  func averagePaceSecPerKm(at date: Date = Date()) -> Double? {
    guard distanceM >= 50 else { return nil }
    return elapsed(at: date) / (distanceM / 1000)
  }

  // MARK: starting

  /// Started from the list on the watch.
  /// `route`: a saved route to follow (always recorded outdoors).
  func start(_ sport: WatchSport, outdoor: Bool, route: SavedRoute? = nil) async {
    let configuration = HKWorkoutConfiguration()
    configuration.activityType = sport.activityType
    configuration.locationType = outdoor || route != nil ? .outdoor : .indoor
    await start(configuration, sport: sport, route: route)
  }

  /// Started by the iPhone, which hands over only the HealthKit configuration
  /// (and, in the application context, the route picked on the phone).
  func start(_ configuration: HKWorkoutConfiguration) async {
    let sport = WatchSport.forActivityType(configuration.activityType)
    let route = RouteStore.shared.takePendingRoute()
    await start(configuration, sport: sport, route: route.flatMap { sport.tracksDistance && configuration.locationType == .outdoor ? $0 : nil })
  }

  private func start(_ configuration: HKWorkoutConfiguration, sport: WatchSport, route: SavedRoute?) async {
    guard !isActive else { return }
    RecentSports.shared.used(sport.typeKey)
    errorMessage = nil
    summary = nil
    do {
      try await requestAuthorization()
      let session = try HKWorkoutSession(healthStore: healthStore, configuration: configuration)
      let builder = session.associatedWorkoutBuilder()
      builder.dataSource = HKLiveWorkoutDataSource(healthStore: healthStore, workoutConfiguration: configuration)
      attach(session: session, builder: builder, sport: sport)
      follow(route)

      let start = Date()
      session.startActivity(with: start)
      startDate = start
      try await builder.beginCollection(at: start)
      var metadata: [String: Any] = [ascensisTypeKeyMetadata: sport.typeKey]
      if let route { metadata[ascensisRouteIdMetadata] = route.id }
      try await builder.addMetadata(metadata)
      if sport.hasOutdoorChoice && configuration.locationType == .outdoor { startRoute() }
      // Best effort: without a reachable iPhone the workout still records on the watch.
      try? await session.startMirroringToCompanionDevice()
      sendMetrics(force: true)
    } catch {
      errorMessage = error.localizedDescription
      reset()
    }
  }

  /// Picks up a workout the system restored after the app was relaunched mid-session.
  func recover() async {
    do {
      guard let session = try await healthStore.recoverActiveWorkoutSession() else { return }
      let builder = session.associatedWorkoutBuilder()
      builder.dataSource = HKLiveWorkoutDataSource(healthStore: healthStore, workoutConfiguration: session.workoutConfiguration)
      let typeKey = builder.metadata[ascensisTypeKeyMetadata] as? String
      attach(session: session, builder: builder, sport: typeKey.flatMap(WatchSport.forTypeKey) ?? WatchSport.forActivityType(session.workoutConfiguration.activityType))
      follow((builder.metadata[ascensisRouteIdMetadata] as? String).flatMap { RouteStore.shared.route(id: $0) })
      startDate = builder.startDate
      state = session.state
      try? await session.startMirroringToCompanionDevice()
    } catch {
      errorMessage = error.localizedDescription
    }
  }

  private func attach(session: HKWorkoutSession, builder: HKLiveWorkoutBuilder, sport: WatchSport) {
    session.delegate = self
    builder.delegate = self
    self.session = session
    self.builder = builder
    self.sport = sport
    recordsDistance = sport.tracksDistance || (sport.outdoorTracking && session.workoutConfiguration.locationType == .outdoor)
    // HealthKit does not collect distance for a field sport unless asked to.
    if recordsDistance && !sport.tracksDistance {
      builder.dataSource?.enableCollection(for: HKQuantityType(.distanceWalkingRunning), predicate: nil)
    }
    heartRate = 0
    distanceM = 0
    energyKcal = 0
    route = []
    distanceHistory = []
    currentPaceSecPerKm = nil
    elevationGainM = 0
    climbBase = nil
  }

  private func follow(_ route: SavedRoute?) {
    plannedRoute = route
    guide = route.flatMap(RouteGuide.init(route:))
    plannedPoints = guide?.points ?? []
    routeAlongM = 0
    offRoute = false
    routeCompleted = false
    offFixes = 0
    onFixes = 0
  }

  // MARK: controls

  func pause() { session?.pause() }
  func resume() { session?.resume() }
  func end() { session?.stopActivity(with: Date()) }

  func dismissSummary() { summary = nil }

  #if DEBUG
  /// Simulator screenshots only: `-AscensisDemo recording|paused|summary` fills the screens with sample numbers.
  func loadDemo(_ mode: String) {
    guard ["recording", "paused", "summary"].contains(mode) else { return }
    let sport = WatchSport.forTypeKey(UserDefaults.standard.string(forKey: "AscensisDemoSport") ?? "running") ?? WatchSport.all[0]
    self.sport = sport
    startDate = Date().addingTimeInterval(-1_935)
    heartRate = 152
    distanceM = sport.tracksDistance ? 6_420 : 0
    energyKcal = 412
    currentPaceSecPerKm = sport.tracksDistance ? 296 : nil
    route = (0..<120).map { i in
      let t = Double(i) / 18
      return CLLocationCoordinate2D(latitude: 38.72 + sin(t) * 0.004 + Double(i) * 0.00003, longitude: -9.14 + cos(t * 0.8) * 0.006)
    }
    demoElapsed = 1_935
    elevationGainM = sport.tracksDistance ? 128 : 0
    if UserDefaults.standard.bool(forKey: "AscensisDemoRoute") {
      RouteStore.shared.loadDemo()
      follow(RouteStore.shared.routes.first)
      if let guide { route = Array(guide.points.prefix(Int(Double(guide.points.count) * 0.62))) }
      routeAlongM = (guide?.totalM ?? 0) * 0.62
      offRoute = UserDefaults.standard.bool(forKey: "AscensisDemoOffRoute")
    }
    switch mode {
    case "summary": summary = WorkoutSummary(sport: sport, durationSec: 1_935, distanceM: distanceM, averageHeartRate: 148, energyKcal: 412, saved: true, elevationGainM: elevationGainM, routeName: plannedRoute?.name, routeCompleted: plannedRoute != nil, previousBestSec: plannedRoute?.bestSec)
    case "paused": state = .paused
    default: state = .running
    }
  }
  private var demoElapsed: TimeInterval?
  /// Demo numbers are showing (no real session).
  var isDemo: Bool { demoElapsed != nil && session == nil }
  #endif

  // MARK: route

  private func startRoute() {
    routeBuilder = HKWorkoutRouteBuilder(healthStore: healthStore, device: nil)
    routePoints = 0
    locationManager.delegate = self
    locationManager.desiredAccuracy = kCLLocationAccuracyBest
    locationManager.activityType = .fitness
    locationManager.allowsBackgroundLocationUpdates = true
    locationManager.requestWhenInUseAuthorization()
    locationManager.startUpdatingLocation()
  }

  // MARK: ending

  private func finish(at date: Date) async {
    guard !finishing, let session, let builder, let sport else { return }
    finishing = true
    locationManager.stopUpdatingLocation()
    var saved = false
    var workoutId: String?
    do {
      if elevationGainM > 0 {
        try? await builder.addMetadata([HKMetadataKeyElevationAscended: HKQuantity(unit: .meter(), doubleValue: elevationGainM.rounded())])
      }
      try await builder.endCollection(at: date)
      if let workout = try await builder.finishWorkout() {
        saved = true
        workoutId = workout.uuid.uuidString
        if let routeBuilder, routePoints > 1 {
          _ = try? await routeBuilder.finishRoute(with: workout, metadata: nil)
        }
      }
    } catch {
      errorMessage = error.localizedDescription
    }
    let heartRateStats = builder.statistics(for: HKQuantityType(.heartRate))
    let average = heartRateStats?.averageQuantity()?.doubleValue(for: .count().unitDivided(by: .minute()))
    summary = WorkoutSummary(sport: sport, durationSec: builder.elapsedTime, distanceM: distanceM, averageHeartRate: average, energyKcal: energyKcal, saved: saved, elevationGainM: elevationGainM > 0 ? elevationGainM : nil, routeName: plannedRoute?.name, routeCompleted: routeCompleted, previousBestSec: plannedRoute?.bestSec)
    await send([
      "kind": "ended",
      "typeKey": sport.typeKey,
      "workoutId": workoutId as Any,
      "saved": saved,
      "startedAt": (startDate?.timeIntervalSince1970 ?? 0) * 1000,
      "durationSec": builder.elapsedTime,
      "distanceM": distanceM,
      "averageHeartRate": average as Any,
      "energyKcal": energyKcal,
      "routeId": plannedRoute?.id as Any,
    ])
    session.end()
  }

  private func reset() {
    session = nil
    builder = nil
    routeBuilder = nil
    sport = nil
    recordsDistance = false
    startDate = nil
    state = .notStarted
    finishing = false
    follow(nil)
  }

  // MARK: talking to the iPhone

  /// Live numbers for the iPhone, at most once a second unless forced.
  private func sendMetrics(force: Bool = false) {
    guard let sport, let startDate else { return }
    let now = Date()
    guard force || now.timeIntervalSince(lastSentAt) >= 1 else { return }
    lastSentAt = now
    var message: [String: Any] = [
      "kind": "metrics",
      "typeKey": sport.typeKey,
      "state": state == .paused ? "paused" : "running",
      "startedAt": startDate.timeIntervalSince1970 * 1000,
      "elapsedSec": elapsed(at: now),
      "heartRate": heartRate,
      "distanceM": distanceM,
      "energyKcal": energyKcal,
      "tracksDistance": recordsDistance,
    ]
    // The route so far as an encoded polyline: when it has changed, and always on a forced send (pause, resume).
    if route.count > 1, force || (routeVersion != sentRouteVersion && now.timeIntervalSince(routeSentAt) >= 5) {
      message["route"] = encodePolyline(route)
      sentRouteVersion = routeVersion
      routeSentAt = now
    }
    Task { await send(message) }
  }

  private func send(_ message: [String: Any]) async {
    guard let session, let data = try? JSONSerialization.data(withJSONObject: message.compactMapValues { $0 is NSNull ? nil : $0 }) else { return }
    try? await session.sendToRemoteWorkoutSession(data: data)
  }

  fileprivate func handleState(_ newState: HKWorkoutSessionState, at date: Date) {
    state = newState
    switch newState {
    case .stopped: Task { await finish(at: date) }
    case .ended: reset()
    default: sendMetrics(force: true)
    }
  }

  fileprivate func handleStatistics(_ builder: HKLiveWorkoutBuilder, types: Set<HKSampleType>) {
    for type in types {
      guard let quantityType = type as? HKQuantityType, let stats = builder.statistics(for: quantityType) else { continue }
      switch quantityType {
      case HKQuantityType(.heartRate):
        heartRate = stats.mostRecentQuantity()?.doubleValue(for: .count().unitDivided(by: .minute())) ?? heartRate
      case HKQuantityType(.activeEnergyBurned):
        energyKcal = stats.sumQuantity()?.doubleValue(for: .kilocalorie()) ?? energyKcal
      case HKQuantityType(.distanceWalkingRunning), HKQuantityType(.distanceCycling):
        distanceM = stats.sumQuantity()?.doubleValue(for: .meter()) ?? distanceM
        recordDistance()
      default:
        break
      }
    }
    sendMetrics()
  }
}

extension WorkoutManager {
  /// Keeps 30 s of distance readings for the current pace.
  fileprivate func recordDistance() {
    let now = Date()
    distanceHistory.append((now, distanceM))
    distanceHistory.removeAll { now.timeIntervalSince($0.at) > 30 }
    guard state == .running, let first = distanceHistory.first, now.timeIntervalSince(first.at) >= 10 else { return }
    let meters = distanceM - first.meters
    currentPaceSecPerKm = meters >= 15 ? now.timeIntervalSince(first.at) / (meters / 1000) : nil
  }

  fileprivate func appendRoute(_ locations: [CLLocation]) {
    for location in locations {
      trackClimb(location)
      guideAlong(location)
    }
    route.append(contentsOf: locations.map(\.coordinate))
    routeVersion += 1
    // Drawing only: keep it under 600 points by dropping every other one.
    if route.count > 600 { route = route.enumerated().filter { $0.offset % 2 == 0 || $0.offset == route.count - 1 }.map(\.element) }
  }
}

extension WorkoutManager {
  /// Off the route for 3 fixes in a row past 40 m: one buzz. Back on it for 3 fixes inside 25 m: another.
  private static let offRouteM = 40.0
  private static let backOnRouteM = 25.0

  fileprivate func guideAlong(_ location: CLLocation) {
    guard var guide, !routeCompleted else { return }
    let fix = guide.locate(location.coordinate)
    self.guide = guide
    // Progress only moves forward, so a GPS wobble does not count back; and only from a fix on
    // the route, so a GPS jump (or a shortcut) never counts ground not run.
    if fix.offM <= Self.offRouteM { routeAlongM = max(routeAlongM, fix.alongM) }
    if fix.offM > Self.offRouteM { offFixes += 1; onFixes = 0 } else if fix.offM < Self.backOnRouteM { onFixes += 1; offFixes = 0 }
    if !offRoute && offFixes >= 3 {
      offRoute = true
      WKInterfaceDevice.current().play(.failure)
    } else if offRoute && onFixes >= 3 {
      offRoute = false
      WKInterfaceDevice.current().play(.success)
    }
    // Finished: near the end of the route having covered most of it.
    if guide.totalM - routeAlongM < 40 && distanceM >= guide.totalM * 0.9 {
      routeCompleted = true
      WKInterfaceDevice.current().play(.notification)
    }
  }

  fileprivate func trackClimb(_ location: CLLocation) {
    guard location.verticalAccuracy >= 0, location.verticalAccuracy <= 25 else { return }
    let altitude = location.altitude
    if let base = climbBase, altitude >= base {
      if altitude - base >= 3 {
        elevationGainM += altitude - base
        climbBase = altitude
      }
    } else {
      climbBase = altitude
    }
  }
}

extension WorkoutManager: HKWorkoutSessionDelegate {
  nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {
    Task { @MainActor in self.handleState(toState, at: date) }
  }

  nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
    Task { @MainActor in self.errorMessage = error.localizedDescription }
  }

  nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didDisconnectFromRemoteDeviceWithError error: Error?) {
    // The iPhone went away (out of range, app closed). The workout carries on here.
  }
}

extension WorkoutManager: HKLiveWorkoutBuilderDelegate {
  nonisolated func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
    Task { @MainActor in self.handleStatistics(workoutBuilder, types: collectedTypes) }
  }

  nonisolated func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
}

extension WorkoutManager: CLLocationManagerDelegate {
  nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    // Same accuracy bar as routes recorded on the phone (engine LIVE_MAX_ACCURACY_M).
    let usable = locations.filter { $0.horizontalAccuracy >= 0 && $0.horizontalAccuracy <= 50 }
    guard !usable.isEmpty else { return }
    Task { @MainActor in
      guard let routeBuilder = self.routeBuilder, self.state == .running else { return }
      do {
        try await routeBuilder.insertRouteData(usable)
        self.routePoints += usable.count
        self.appendRoute(usable)
      } catch {}
    }
  }
}

/// Google's encoded polyline (precision 1e5), the format the iPhone stores and draws routes in
/// (engine `encodePolyline`). The Wear OS app has the same encoder (PhoneLink.kt).
func encodePolyline(_ points: [CLLocationCoordinate2D]) -> String {
  var out = ""
  var lastLat = 0
  var lastLng = 0
  func put(_ delta: Int) {
    var n = delta < 0 ? ~(delta << 1) : delta << 1
    while n >= 0x20 {
      out.unicodeScalars.append(UnicodeScalar(UInt8((0x20 | (n & 0x1f)) + 63)))
      n >>= 5
    }
    out.unicodeScalars.append(UnicodeScalar(UInt8(n + 63)))
  }
  for p in points {
    // JavaScript's Math.round (halves toward +∞), so both ends agree to the last digit.
    let lat = Int((p.latitude * 1e5 + 0.5).rounded(.down))
    let lng = Int((p.longitude * 1e5 + 0.5).rounded(.down))
    put(lat - lastLat)
    put(lng - lastLng)
    lastLat = lat
    lastLng = lng
  }
  return out
}
