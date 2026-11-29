import SwiftUI

/// Ascensis on the wrist: the app's dark palette (apps/mobile/src/theme, `dark`),
/// the logo's gold ring as the main shape, lavender as the second accent,
/// small tracked uppercase labels and thin tabular numbers.
enum Theme {
  static let bg = Color(hex: 0x0B0D14)
  static let surface = Color(hex: 0x15141D)
  static let surfaceRaised = Color(hex: 0x1E1C28)
  static let line = Color(hex: 0x2A2735)
  static let lineStrong = Color(hex: 0x3E3A4C)
  static let text = Color(hex: 0xEEEAF2)
  static let textMuted = Color(hex: 0xB1A9BD)
  static let textFaint = Color(hex: 0x8A8398)
  static let gold = Color(hex: 0xF2C97F)
  static let goldDeep = Color(hex: 0xD4AA62)
  static let lume = Color(hex: 0xB7A6C3)
  static let danger = Color(hex: 0xE08A80)

  /// Zone 1 → 5, lavender rising into gold.
  static let zones: [Color] = [Color(hex: 0x7E7391), lume, Color(hex: 0xD6BC9E), gold, danger]

  /// A big live number: thin and tabular so it does not jump as it changes.
  static func number(_ size: CGFloat) -> Font { .system(size: size, weight: .thin).monospacedDigit() }
  static func figure(_ size: CGFloat) -> Font { .system(size: size, weight: .light).monospacedDigit() }
}

extension Color {
  init(hex: UInt32) {
    self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
  }
}

/// The app's label style: 11 pt medium, uppercase, tracked.
struct TrackedLabel: View {
  let text: LocalizedStringKey
  var color: Color = Theme.textFaint
  init(_ text: LocalizedStringKey, color: Color = Theme.textFaint) {
    self.text = text
    self.color = color
  }
  var body: some View {
    Text(text).font(.system(size: 11, weight: .medium)).tracking(1.2).textCase(.uppercase).foregroundStyle(color).lineLimit(1)
  }
}

/// The hairline rule used between blocks in the app.
struct Hairline: View {
  var color: Color = Theme.lineStrong
  var body: some View { Rectangle().fill(color).frame(height: 1) }
}

// MARK: formatting

enum Format {
  static var usesMiles: Bool { Locale.current.measurementSystem == .us }

  static func clock(_ seconds: TimeInterval) -> String {
    let s = max(0, Int(seconds))
    return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%02d:%02d", s / 60, s % 60)
  }

  /// Distance value and its unit, separately so the unit can be drawn smaller.
  static func distance(_ meters: Double) -> (String, String) {
    let value = usesMiles ? meters / 1609.344 : meters / 1000
    return (String(format: "%.2f", value), usesMiles ? "mi" : "km")
  }

  static func climb(_ meters: Double) -> String {
    usesMiles ? "\(Int((meters * 3.28084).rounded())) ft" : "\(Int(meters.rounded())) m"
  }

  static func pace(secPerKm: Double?) -> (String, String) {
    let unit = usesMiles ? "/mi" : "/km"
    guard let secPerKm, secPerKm.isFinite, secPerKm > 0 else { return ("--:--", unit) }
    let perUnit = Int((usesMiles ? secPerKm * 1.609344 : secPerKm).rounded())
    guard perUnit < 3600 else { return ("--:--", unit) }
    return (String(format: "%d:%02d", perUnit / 60, perUnit % 60), unit)
  }
}
