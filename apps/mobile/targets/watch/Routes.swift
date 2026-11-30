import CoreLocation
import Foundation
import WatchConnectivity

/// A route the athlete saved in the iPhone app, as the phone sends it.
struct SavedRoute: Codable, Identifiable, Hashable {
  let id: String
  let name: String
  let typeKey: String
  /// Google encoded polyline.
  let polyline: String
  let distanceM: Double
  let elevationGainM: Double?
  let bestSec: Double?
  let attempts: Int

  var points: [CLLocationCoordinate2D] { Polyline.decode(polyline) }

  static func == (a: SavedRoute, b: SavedRoute) -> Bool { a.id == b.id && a.polyline == b.polyline && a.bestSec == b.bestSec && a.name == b.name }
  func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

let ascensisRouteIdMetadata = "AscensisRouteId"

/// On-foot sports share routes (a hike can be run); others keep to their own.
private let footSports: Set<String> = ["running", "walking", "hiking", "wheelchair_racing"]
func sameRouteFamily(_ a: String, _ b: String) -> Bool { a == b || (footSports.contains(a) && footSports.contains(b)) }

/// The saved routes on this watch. The iPhone sends the whole list as a file
/// whenever it changes; the newest file replaces the old one.
@MainActor
final class RouteStore: NSObject, ObservableObject {
  static let shared = RouteStore()

  @Published private(set) var routes: [SavedRoute] = []
  private var consumedPendingAt: Double = 0

  private static var fileURL: URL {
    FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("ascensis-routes.json")
  }

  private struct Payload: Codable { let version: Int; let routes: [SavedRoute] }

  func activate() {
    load()
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func routes(for sport: WatchSport) -> [SavedRoute] { routes.filter { sameRouteFamily($0.typeKey, sport.typeKey) } }
  func route(id: String) -> SavedRoute? { routes.first { $0.id == id } }

  /// A route the iPhone asked for when it started this workout (in the last two minutes, used once).
  func takePendingRoute() -> SavedRoute? {
    guard WCSession.isSupported() else { return nil }
    let context = WCSession.default.receivedApplicationContext
    guard let id = context["pendingRouteId"] as? String, !id.isEmpty, let at = context["pendingAt"] as? Double else { return nil }
    guard at > consumedPendingAt, Date().timeIntervalSince1970 - at < 120 else { return nil }
    consumedPendingAt = at
    return route(id: id)
  }

  private func load() {
    guard let data = try? Data(contentsOf: Self.fileURL), let payload = try? JSONDecoder().decode(Payload.self, from: data) else { return }
    routes = payload.routes
  }

  fileprivate func received(_ data: Data) {
    guard let payload = try? JSONDecoder().decode(Payload.self, from: data) else { return }
    try? data.write(to: Self.fileURL, options: .atomic)
    routes = payload.routes
  }

  #if DEBUG
  /// Simulator screenshots: two sample routes around Lisbon.
  func loadDemo() {
    let loop = (0..<160).map { i -> CLLocationCoordinate2D in
      let t = Double(i) / 159 * 2 * .pi
      return CLLocationCoordinate2D(latitude: 38.7225 + sin(t) * 0.006 + sin(t * 3) * 0.0008, longitude: -9.1395 + cos(t) * 0.009)
    }
    let ridge = (0..<120).map { i -> CLLocationCoordinate2D in
      let t = Double(i) / 119
      return CLLocationCoordinate2D(latitude: 38.79 + t * 0.03 + sin(t * 9) * 0.002, longitude: -9.39 + t * 0.02 + cos(t * 7) * 0.003)
    }
    routes = [
      SavedRoute(id: "demo-loop", name: "Monsanto loop", typeKey: "running", polyline: Polyline.encode(loop), distanceM: 8_420, elevationGainM: 186, bestSec: 2_412, attempts: 7),
      SavedRoute(id: "demo-ridge", name: "Sintra ridge", typeKey: "hiking", polyline: Polyline.encode(ridge), distanceM: 12_900, elevationGainM: 540, bestSec: nil, attempts: 0),
    ]
  }
  #endif
}

extension RouteStore: WCSessionDelegate {
  nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    // A list sent while this app was not running is waiting in the last context.
    if let keys = session.receivedApplicationContext["recentSports"] as? [String] {
      Task { @MainActor in RecentSports.shared.received(keys) }
    }
  }

  nonisolated func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
    if let keys = context["recentSports"] as? [String] {
      Task { @MainActor in RecentSports.shared.received(keys) }
    }
  }

  nonisolated func session(_ session: WCSession, didReceive file: WCSessionFile) {
    guard (file.metadata?["kind"] as? String) == "routes", let data = try? Data(contentsOf: file.fileURL) else { return }
    // The file is deleted when this returns, so it is read here and handed over as data.
    Task { @MainActor in RouteStore.shared.received(data) }
  }
}

// MARK: - following a route

/// Where the athlete is along a saved route: how far along, how far off it.
///
/// The route is a polyline with cumulative distances; each fix is projected onto
/// the nearest segment. The search starts near the last match so a route that
/// crosses itself (a loop, an out-and-back) does not jump ahead.
struct RouteGuide {
  let points: [CLLocationCoordinate2D]
  /// Distance from the start to each point, metres.
  let cumulative: [Double]
  var totalM: Double { cumulative.last ?? 0 }
  private(set) var lastIndex = 0

  init?(route: SavedRoute) {
    let points = route.points
    guard points.count > 1 else { return nil }
    self.points = points
    var cumulative = [0.0]
    for i in 1..<points.count { cumulative.append(cumulative[i - 1] + Geo.distance(points[i - 1], points[i])) }
    self.cumulative = cumulative
  }

  struct Fix { let alongM: Double; let offM: Double }

  mutating func locate(_ c: CLLocationCoordinate2D) -> Fix {
    // Near the last match first (back a little, well ahead), then everywhere if that is far off.
    let window = max(0, lastIndex - 10)...min(points.count - 2, lastIndex + 150)
    var best = nearest(c, in: window)
    if best.offM > 60 {
      let global = nearest(c, in: 0...(points.count - 2))
      if global.offM < best.offM - 20 { best = global }
    }
    lastIndex = best.index
    return Fix(alongM: best.alongM, offM: best.offM)
  }

  private func nearest(_ c: CLLocationCoordinate2D, in range: ClosedRange<Int>) -> (index: Int, alongM: Double, offM: Double) {
    var result = (index: range.lowerBound, alongM: 0.0, offM: Double.greatestFiniteMagnitude)
    for i in range {
      let (t, off) = Geo.project(c, onto: points[i], points[i + 1])
      if off < result.offM {
        result = (i, cumulative[i] + t * (cumulative[i + 1] - cumulative[i]), off)
      }
    }
    return result
  }
}

enum Geo {
  static func distance(_ a: CLLocationCoordinate2D, _ b: CLLocationCoordinate2D) -> Double {
    CLLocation(latitude: a.latitude, longitude: a.longitude).distance(from: CLLocation(latitude: b.latitude, longitude: b.longitude))
  }

  /// Projects `p` onto segment a→b on a local flat plane: (share along the segment, distance off it in metres).
  static func project(_ p: CLLocationCoordinate2D, onto a: CLLocationCoordinate2D, _ b: CLLocationCoordinate2D) -> (Double, Double) {
    let k = cos(a.latitude * .pi / 180) * 111_320.0
    let ax = 0.0, ay = 0.0
    let bx = (b.longitude - a.longitude) * k, by = (b.latitude - a.latitude) * 110_540
    let px = (p.longitude - a.longitude) * k, py = (p.latitude - a.latitude) * 110_540
    let len2 = (bx - ax) * (bx - ax) + (by - ay) * (by - ay)
    let t = len2 > 0 ? min(1, max(0, (px * bx + py * by) / len2)) : 0
    let dx = px - t * bx, dy = py - t * by
    return (t, (dx * dx + dy * dy).squareRoot())
  }
}

/// Google encoded polylines, as the API stores routes (1e-5 degrees).
enum Polyline {
  static func decode(_ encoded: String) -> [CLLocationCoordinate2D] {
    let bytes = Array(encoded.utf8)
    var index = 0, lat = 0, lng = 0
    var out: [CLLocationCoordinate2D] = []
    func next() -> Int? {
      var result = 0, shift = 0
      while index < bytes.count {
        let b = Int(bytes[index]) - 63
        index += 1
        result |= (b & 0x1f) << shift
        shift += 5
        if b < 0x20 { return (result & 1) != 0 ? ~(result >> 1) : result >> 1 }
      }
      return nil
    }
    while index < bytes.count {
      guard let dLat = next(), let dLng = next() else { break }
      lat += dLat
      lng += dLng
      out.append(CLLocationCoordinate2D(latitude: Double(lat) / 1e5, longitude: Double(lng) / 1e5))
    }
    return out
  }

  static func encode(_ points: [CLLocationCoordinate2D]) -> String {
    var out = "", lastLat = 0, lastLng = 0
    func put(_ v: Int) {
      var v = v < 0 ? ~(v << 1) : v << 1
      while v >= 0x20 {
        out.unicodeScalars.append(UnicodeScalar(UInt8((0x20 | (v & 0x1f)) + 63)))
        v >>= 5
      }
      out.unicodeScalars.append(UnicodeScalar(UInt8(v + 63)))
    }
    for p in points {
      let lat = Int((p.latitude * 1e5).rounded()), lng = Int((p.longitude * 1e5).rounded())
      put(lat - lastLat)
      put(lng - lastLng)
      lastLat = lat
      lastLng = lng
    }
    return out
  }
}
