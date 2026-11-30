import Foundation
import HealthKit
import WatchConnectivity

/// The iPhone end of a workout recorded on Apple Watch.
///
/// The watch owns the workout (sensors, GPS, saving to Health) and mirrors its
/// session here. The mirroring handler must be installed at launch, because the
/// system can launch this app in the background just to deliver a session the
/// athlete started on the watch; it is installed from `AscensisWatchAppDelegate`.
final class WatchSessionCenter: NSObject {
  static let shared = WatchSessionCenter()

  let healthStore = HKHealthStore()
  /// Set by the Expo module while JavaScript is listening.
  var emit: ((String, [String: Any]) -> Void)?

  private let queue = DispatchQueue(label: "app.ascensis.watch")
  /// The mirrored `HKWorkoutSession` (iOS 17+); untyped so the class builds for older iOS too.
  private var mirrored: AnyObject?
  @available(iOS 17.0, *)
  private var session: HKWorkoutSession? {
    get { mirrored as? HKWorkoutSession }
    set { mirrored = newValue }
  }
  /// The latest state, so JavaScript that starts late (cold launch) can catch up.
  private(set) var latest: [String: Any]?
  private var installed = false

  func install() {
    guard !installed else { return }
    installed = true
    if #available(iOS 17.0, *) {
      healthStore.workoutSessionMirroringStartHandler = { [weak self] session in
        self?.attach(session)
      }
    }
    if WCSession.isSupported() {
      WCSession.default.delegate = self
      WCSession.default.activate()
    }
  }

  // MARK: availability

  /// Whether a paired Apple Watch has the Ascensis watch app installed.
  func availability() -> [String: Any] {
    guard #available(iOS 17.0, *), HKHealthStore.isHealthDataAvailable(), WCSession.isSupported() else {
      return ["supported": false, "paired": false, "installed": false]
    }
    let wc = WCSession.default
    let ready = wc.activationState == .activated
    return ["supported": true, "paired": ready && wc.isPaired, "installed": ready && wc.isPaired && wc.isWatchAppInstalled]
  }

  // MARK: starting from the phone

  func start(activityType: UInt, outdoor: Bool, routeId: String?, completion: @escaping (Error?) -> Void) {
    guard let type = HKWorkoutActivityType(rawValue: activityType) else {
      completion(NSError(domain: "AscensisWatch", code: 1, userInfo: [NSLocalizedDescriptionKey: "Unknown workout type."]))
      return
    }
    let share: Set<HKSampleType> = [HKObjectType.workoutType()]
    var read: Set<HKObjectType> = [HKObjectType.workoutType()]
    if let hr = HKObjectType.quantityType(forIdentifier: .heartRate) { read.insert(hr) }
    healthStore.requestAuthorization(toShare: share, read: read) { [weak self] _, error in
      if let error { return completion(error) }
      // The route to follow rides in the application context: the workout configuration cannot carry it.
      // The watch only takes it up for a start in the next couple of minutes.
      self?.sendPendingRoute(routeId)
      let configuration = HKWorkoutConfiguration()
      configuration.activityType = type
      configuration.locationType = outdoor ? .outdoor : .indoor
      // Wakes the watch app, which starts the workout and mirrors it back here.
      self?.healthStore.startWatchApp(with: configuration) { _, error in completion(error) }
    }
  }

  // MARK: saved routes

  private static let routesHashKey = "AscensisWatchRoutesHash"

  /// Sends the athlete's saved routes to the watch as one JSON file. Background
  /// file transfers queue while the watch is away and arrive when it is back.
  func syncRoutes(_ json: String) {
    guard WCSession.isSupported() else { return }
    let wc = WCSession.default
    guard wc.activationState == .activated, wc.isPaired, wc.isWatchAppInstalled else { return }
    let hash = String(json.hashValue)
    // Unchanged since the last send: nothing to do (hashValue is per launch, so a relaunch sends once).
    if UserDefaults.standard.string(forKey: Self.routesHashKey) == hash { return }
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("ascensis-routes-\(UUID().uuidString).json")
    do { try json.data(using: .utf8)?.write(to: url, options: .atomic) } catch { return }
    // Only the newest list matters.
    for transfer in wc.outstandingFileTransfers where (transfer.file.metadata?["kind"] as? String) == "routes" { transfer.cancel() }
    wc.transferFile(url, metadata: ["kind": "routes"])
    UserDefaults.standard.set(hash, forKey: Self.routesHashKey)
  }

  private func sendPendingRoute(_ routeId: String?) {
    updateContext(["pendingRouteId": routeId ?? "", "pendingAt": Date().timeIntervalSince1970])
  }

  /// The athlete's recent sports, newest first; the watch orders its ring by them.
  func syncRecentSports(_ keys: [String]) {
    updateContext(["recentSports": keys])
  }

  /// The application context is one dictionary that replaces the last: merge so the
  /// pending route and the recent sports never wipe each other out.
  private func updateContext(_ values: [String: Any]) {
    guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
    var context = WCSession.default.applicationContext
    for (key, value) in values { context[key] = value }
    try? WCSession.default.updateApplicationContext(context)
  }

  // MARK: controls (forwarded to the watch by HealthKit)

  func pause() { if #available(iOS 17.0, *) { queue.async { self.session?.pause() } } }
  func resume() { if #available(iOS 17.0, *) { queue.async { self.session?.resume() } } }
  func end() { if #available(iOS 17.0, *) { queue.async { self.session?.stopActivity(with: Date()) } } }

  // MARK: session

  @available(iOS 17.0, *)
  private func attach(_ session: HKWorkoutSession) {
    queue.async {
      self.mirrored = session
      session.delegate = self
      self.publish("state", ["state": Self.name(session.state), "startedAt": (session.startDate?.timeIntervalSince1970 ?? Date().timeIntervalSince1970) * 1000])
    }
  }

  private func publish(_ event: String, _ body: [String: Any]) {
    if event != "ended" { latest = body.merging(["event": event]) { _, new in new } } else { latest = nil }
    DispatchQueue.main.async { self.emit?(event, body) }
  }

  @available(iOS 17.0, *)
  private static func name(_ state: HKWorkoutSessionState) -> String {
    switch state {
    case .running: return "running"
    case .paused: return "paused"
    case .stopped: return "stopping"
    case .ended: return "ended"
    case .prepared: return "prepared"
    default: return "idle"
    }
  }
}

@available(iOS 17.0, *)
extension WatchSessionCenter: HKWorkoutSessionDelegate {
  func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {
    queue.async {
      if toState == .ended { self.mirrored = nil }
      self.publish("state", ["state": Self.name(toState)])
    }
  }

  func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
    queue.async { self.publish("error", ["message": error.localizedDescription]) }
  }

  func workoutSession(_ workoutSession: HKWorkoutSession, didReceiveDataFromRemoteWorkoutSession data: [Data]) {
    queue.async {
      for item in data {
        guard let message = (try? JSONSerialization.jsonObject(with: item)) as? [String: Any], let kind = message["kind"] as? String else { continue }
        self.publish(kind == "ended" ? "ended" : "metrics", message)
      }
    }
  }

  func workoutSession(_ workoutSession: HKWorkoutSession, didDisconnectFromRemoteDeviceWithError error: Error?) {
    queue.async {
      self.mirrored = nil
      self.publish("state", ["state": "disconnected"])
    }
  }
}

extension WatchSessionCenter: WCSessionDelegate {
  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
  func session(_ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?) {
    try? FileManager.default.removeItem(at: fileTransfer.file.fileURL)
    // A failed send is retried with the next list the app pushes.
    if error != nil { UserDefaults.standard.removeObject(forKey: Self.routesHashKey) }
  }

  func sessionWatchStateDidChange(_ session: WCSession) {
    DispatchQueue.main.async { self.emit?("availability", self.availability()) }
  }
}
