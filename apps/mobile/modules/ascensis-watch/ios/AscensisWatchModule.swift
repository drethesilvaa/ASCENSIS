import ExpoModulesCore

public class AscensisWatchModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AscensisWatch")

    Events("onWatchEvent")

    OnStartObserving("onWatchEvent") {
      WatchSessionCenter.shared.emit = { [weak self] event, body in
        self?.sendEvent("onWatchEvent", body.merging(["event": event]) { _, new in new })
      }
    }

    OnStopObserving("onWatchEvent") {
      WatchSessionCenter.shared.emit = nil
    }

    Function("availability") { () -> [String: Any] in
      WatchSessionCenter.shared.install()
      return WatchSessionCenter.shared.availability()
    }

    /// The live session, if one is mirrored right now (for a JS start after a cold launch).
    Function("current") { () -> [String: Any]? in
      WatchSessionCenter.shared.latest
    }

    AsyncFunction("start") { (activityType: Int, outdoor: Bool, routeId: String?, promise: Promise) in
      WatchSessionCenter.shared.start(activityType: UInt(activityType), outdoor: outdoor, routeId: routeId) { error in
        if let error { promise.reject("ERR_WATCH_START", error.localizedDescription) } else { promise.resolve(nil) }
      }
    }

    /// Saved routes for the watch, as the JSON the watch app reads.
    Function("syncRoutes") { (json: String) in
      WatchSessionCenter.shared.install()
      WatchSessionCenter.shared.syncRoutes(json)
    }

    /// Recent sports, newest first: the watch lists them first.
    Function("syncRecentSports") { (keys: [String]) in
      WatchSessionCenter.shared.install()
      WatchSessionCenter.shared.syncRecentSports(keys)
    }

    Function("pause") { WatchSessionCenter.shared.pause() }
    Function("resume") { WatchSessionCenter.shared.resume() }
    Function("end") { WatchSessionCenter.shared.end() }
  }
}
