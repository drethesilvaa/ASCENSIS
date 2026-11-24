import ExpoModulesCore
import UIKit

/// Screen regions the system reserves outside the safe area.
///
/// iOS 27.1 reports the iPhone Duo's corner status bubble as an "occlusion"
/// reserved region (`-[UIView reservedRegionsOfKind:]`) instead of folding it
/// into the safe-area insets, so layouts that only read the insets draw under
/// it. The API is called by name so this compiles with older SDKs too; there it
/// simply returns no regions.
public class AscensisLayoutModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AscensisLayout")

    AsyncFunction("occlusionRegions") { () -> [[String: Double]] in
      return Self.occlusionRegions()
    }.runOnQueue(.main)
  }

  private static func keyWindow() -> UIWindow? {
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
    return windows.first { $0.isKeyWindow } ?? windows.first
  }

  static func occlusionRegions() -> [[String: Double]] {
    guard
      let window = keyWindow(),
      let kindClass = NSClassFromString("UIViewReservedRegionKind") as? NSObject.Type
    else { return [] }
    let kindSelector = NSSelectorFromString("occlusionRegionKind")
    let regionsSelector = NSSelectorFromString("reservedRegionsOfKind:")
    guard
      kindClass.responds(to: kindSelector),
      window.responds(to: regionsSelector),
      let kind = kindClass.perform(kindSelector)?.takeUnretainedValue(),
      let regions = window.perform(regionsSelector, with: kind)?.takeUnretainedValue() as? [NSObject]
    else { return [] }

    return regions.compactMap { region in
      if let active = region.value(forKey: "active") as? Bool, !active { return nil }
      guard let frame = (region.value(forKey: "frame") as? NSValue)?.cgRectValue, !frame.isEmpty else { return nil }
      return [
        "x": Double(frame.origin.x),
        "y": Double(frame.origin.y),
        "width": Double(frame.size.width),
        "height": Double(frame.size.height),
      ]
    }
  }
}
