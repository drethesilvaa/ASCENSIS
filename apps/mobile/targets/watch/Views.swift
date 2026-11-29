import HealthKit
import MapKit
import SwiftUI
import WatchKit

struct RootView: View {
  @EnvironmentObject private var workout: WorkoutManager

  /// Simulator screenshots only (`-AscensisDemo prestart`).
  private static var demoPreStart: WatchSport? {
    #if DEBUG
    if UserDefaults.standard.string(forKey: "AscensisDemo") == "prestart" { return WatchSport.forTypeKey("running") }
    #endif
    return nil
  }

  var body: some View {
    Group {
      if let summary = workout.summary {
        SummaryView(summary: summary)
      } else if workout.isActive || workout.state == .stopped {
        RecordingView()
      } else if let demo = Self.demoPreStart {
        PreStartView(sport: demo)
      } else {
        NavigationStack { SportRingView() }
      }
    }
    .background(Theme.bg.ignoresSafeArea())
    .tint(Theme.gold)
  }
}

// MARK: - choosing a sport: the ring

/// The sports sit on a ring, like the gold ring of the Ascensis mark. The Digital Crown
/// turns it; the chosen sport sits at three o'clock and is named in the middle.
struct SportRingView: View {
  @EnvironmentObject private var workout: WorkoutManager
  @State private var crown: Double = 0
  @State private var chosen: WatchSport?

  private let sports = WatchSport.all
  /// Positions on the ring, either side of the selected one.
  private let slots = Array(-4...5)

  private var selected: Int {
    let n = Double(sports.count)
    return Int(((crown.rounded().truncatingRemainder(dividingBy: n)) + n).truncatingRemainder(dividingBy: n))
  }

  var body: some View {
    GeometryReader { geo in
      let size = min(geo.size.width, geo.size.height)
      let radius = size * 0.40
      let icon = size * 0.17
      ZStack {
        Circle().stroke(Theme.line, lineWidth: 1).frame(width: radius * 2, height: radius * 2)
        ForEach(slots, id: \.self) { slot in
          let index = (selected + slot + sports.count * 2) % sports.count
          let sport = sports[index]
          let angle = Angle.degrees(Double(slot) * 36)
          let isSelected = slot == 0
          Button {
            withAnimation(.snappy) { crown += Double(slot) }
          } label: {
            Image(systemName: sport.symbol)
              .font(.system(size: icon * 0.48, weight: .medium))
              .foregroundStyle(isSelected ? Theme.bg : Theme.textMuted)
              .frame(width: icon, height: icon)
              .background(Circle().fill(isSelected ? Theme.gold : Theme.surfaceRaised))
              .overlay(Circle().stroke(isSelected ? Theme.gold : Theme.lineStrong, lineWidth: 1))
              .scaleEffect(isSelected ? 1.18 : 1 - abs(Double(slot)) * 0.04)
              .opacity(1 - abs(Double(slot)) * 0.11)
          }
          .buttonStyle(.plain)
          .offset(x: cos(angle.radians) * radius, y: sin(angle.radians) * radius)
          .accessibilityLabel(Text(LocalizedStringKey(sport.name)))
        }
        // The mark: a gold ring around the chosen sport's name.
        Button { chosen = sports[selected] } label: {
          VStack(spacing: 2) {
            TrackedLabel("Ascensis", color: Theme.goldDeep)
            Text(LocalizedStringKey(sports[selected].name))
              .font(.system(size: size * 0.10, weight: .light))
              .foregroundStyle(Theme.text)
              .multilineTextAlignment(.center)
              .minimumScaleFactor(0.6)
              .lineLimit(2)
            TrackedLabel("Start", color: Theme.gold).padding(.top, 2)
          }
          .padding(size * 0.06)
          .frame(width: radius * 1.22, height: radius * 1.22)
          .background(Circle().fill(Theme.surface))
          .overlay(Circle().stroke(Theme.gold, lineWidth: 2))
        }
        .buttonStyle(.plain)
      }
      .frame(width: geo.size.width, height: geo.size.height)
    }
    .focusable()
    .digitalCrownRotation($crown, from: -1_000, through: 1_000, by: 1, sensitivity: .low, isContinuous: true, isHapticFeedbackEnabled: true)
    .animation(.snappy, value: selected)
    .navigationDestination(item: $chosen) { sport in PreStartView(sport: sport) }
    .overlay(alignment: .bottom) {
      if let error = workout.errorMessage {
        Text(error).font(.footnote).foregroundStyle(Theme.danger).padding(.horizontal)
      }
    }
  }
}

// MARK: - before starting

struct PreStartView: View {
  @EnvironmentObject private var workout: WorkoutManager
  let sport: WatchSport
  @State private var outdoor = true
  @State private var countdown: Int?

  var body: some View {
    ZStack {
      if let countdown {
        CountdownView(value: countdown)
      } else {
        VStack(spacing: 10) {
          TrackedLabel(LocalizedStringKey(sport.name), color: Theme.gold)
          HStack(spacing: 14) {
            if sport.tracksDistance {
              RoundAction(symbol: outdoor ? "location.fill" : "house.fill", label: outdoor ? "Outdoor" : "Indoor", filled: false) { outdoor.toggle() }
            }
            RoundAction(symbol: "smallcircle.filled.circle", label: "Start", filled: true) { begin() }
          }
          if sport.tracksDistance {
            Text(outdoor ? "GPS route and distance" : "Distance from motion")
              .font(.system(size: 12))
              .foregroundStyle(Theme.textFaint)
          }
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Theme.bg.ignoresSafeArea())
  }

  /// 3 · 2 · 1, then the workout starts (its clock starts at the end, not the tap).
  private func begin() {
    Task { @MainActor in
      for n in stride(from: 3, through: 1, by: -1) {
        withAnimation(.easeOut(duration: 0.25)) { countdown = n }
        WKInterfaceDevice.current().play(.click)
        try? await Task.sleep(for: .seconds(1))
      }
      WKInterfaceDevice.current().play(.start)
      await workout.start(sport, outdoor: outdoor)
      countdown = nil
    }
  }
}

struct CountdownView: View {
  let value: Int
  var body: some View {
    ZStack {
      Circle().stroke(Theme.line, lineWidth: 3)
      Circle()
        .trim(from: 0, to: Double(4 - value) / 3)
        .stroke(Theme.gold, style: StrokeStyle(lineWidth: 3, lineCap: .round))
        .rotationEffect(.degrees(-90))
        .animation(.linear(duration: 1), value: value)
      Text("\(value)")
        .font(Theme.number(72))
        .foregroundStyle(Theme.gold)
        .contentTransition(.numericText(countsDown: true))
    }
    .padding(18)
  }
}

/// A big round control with its label underneath, like the start screen of a session.
struct RoundAction: View {
  let symbol: String
  let label: LocalizedStringKey
  let filled: Bool
  var tint: Color = Theme.gold
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      VStack(spacing: 6) {
        Image(systemName: symbol)
          .font(.system(size: 24, weight: .medium))
          .foregroundStyle(filled ? Theme.bg : tint)
          .frame(width: 62, height: 62)
          .background(Circle().fill(filled ? tint : Theme.surfaceRaised))
          .overlay(Circle().stroke(tint, lineWidth: filled ? 0 : 1.5))
        Text(label).font(.system(size: 14, weight: .semibold)).foregroundStyle(Theme.text)
      }
    }
    .buttonStyle(.plain)
  }
}

// MARK: - recording

/// One page per metric, scrolled with the Digital Crown. Every page has the same frame:
/// status, time and clock on top, one big number in the middle, two small ones and the
/// pause control at the bottom.
struct RecordingView: View {
  @EnvironmentObject private var workout: WorkoutManager
  @State private var page = 0

  private var pages: [MetricPage] {
    guard let sport = workout.sport else { return [.heartRate] }
    return sport.tracksDistance ? [.averagePace, .currentPace, .heartRate, .distance, .route] : [.heartRate, .calories, .time]
  }

  var body: some View {
    TabView(selection: $page) {
      ForEach(Array(pages.enumerated()), id: \.offset) { index, metric in
        MetricScreen(metric: metric).tag(index)
      }
    }
    .tabViewStyle(.verticalPage)
    .background(Theme.bg.ignoresSafeArea())
    .onAppear { page = Int(UserDefaults.standard.integer(forKey: "AscensisDemoPage")) }
  }
}

enum MetricPage {
  case averagePace, currentPace, heartRate, distance, route, calories, time

  var title: LocalizedStringKey {
    switch self {
    case .averagePace: "Avg pace"
    case .currentPace: "Pace"
    case .heartRate: "Heart rate"
    case .distance: "Distance"
    case .route: "Route"
    case .calories: "Energy"
    case .time: "Time"
    }
  }
}

struct MetricScreen: View {
  @EnvironmentObject private var workout: WorkoutManager
  let metric: MetricPage

  var body: some View {
    TimelineView(.periodic(from: .now, by: 1)) { context in
      let elapsed = workout.elapsed(at: context.date)
      VStack(alignment: .leading, spacing: 0) {
        StatusHeader(elapsed: elapsed)
        // watchOS draws the page dots and the time of day itself.
        Text(metric.title).font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.textMuted)
          .padding(.top, 6)
        Group {
          if metric == .route {
            RouteTrace(points: workout.route).frame(maxWidth: .infinity).frame(height: 62)
          } else if metric == .heartRate {
            HeartRateBlock()
          } else {
            BigValue(value: value(elapsed: elapsed), unit: unit())
          }
        }
        .frame(maxHeight: .infinity)
        Hairline()
        BottomRow()
          .padding(.top, 5)
      }
      .padding(.horizontal, 4)
    }
  }

  private func value(elapsed: TimeInterval) -> String {
    switch metric {
    case .averagePace: return Format.pace(secPerKm: workout.averagePaceSecPerKm()).0
    case .currentPace: return Format.pace(secPerKm: workout.currentPaceSecPerKm).0
    case .distance: return Format.distance(workout.distanceM).0
    case .calories: return "\(Int(workout.energyKcal.rounded()))"
    case .time: return Format.clock(elapsed)
    case .heartRate, .route: return ""
    }
  }

  private func unit() -> String {
    switch metric {
    case .averagePace, .currentPace: return Format.pace(secPerKm: nil).1
    case .distance: return Format.distance(0).1
    case .calories: return "kcal"
    default: return ""
    }
  }
}

/// RECORDING / PAUSED, active time and the time of day, over a gold rule.
struct StatusHeader: View {
  @EnvironmentObject private var workout: WorkoutManager
  let elapsed: TimeInterval

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      HStack(spacing: 5) {
        Circle().fill(workout.state == .paused ? Theme.lume : Theme.gold).frame(width: 6, height: 6)
        TrackedLabel(workout.state == .paused ? "Paused" : workout.state == .stopped ? "Saving" : "Recording", color: workout.state == .paused ? Theme.lume : Theme.gold)
      }
      Text(Format.clock(elapsed)).font(Theme.figure(20)).foregroundStyle(Theme.text)
      Hairline(color: workout.state == .paused ? Theme.lume.opacity(0.6) : Theme.gold.opacity(0.7))
    }
  }
}

struct BigValue: View {
  let value: String
  let unit: String
  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 3) {
      Text(value).font(Theme.number(52)).foregroundStyle(Theme.text).minimumScaleFactor(0.5).lineLimit(1)
      if !unit.isEmpty { Text(unit).font(.system(size: 15, weight: .medium)).foregroundStyle(Theme.textMuted) }
    }
    .frame(maxWidth: .infinity, alignment: .trailing)
  }
}

/// Heart rate with its zone: five segments, lavender into gold, the current one lit.
struct HeartRateBlock: View {
  @EnvironmentObject private var workout: WorkoutManager
  var body: some View {
    VStack(alignment: .trailing, spacing: 6) {
      HStack(alignment: .firstTextBaseline, spacing: 3) {
        Text(workout.heartRate > 0 ? "\(Int(workout.heartRate.rounded()))" : "--").font(Theme.number(52)).foregroundStyle(Theme.text)
        Text("bpm").font(.system(size: 15, weight: .medium)).foregroundStyle(Theme.textMuted)
      }
      HStack(spacing: 3) {
        ForEach(1...5, id: \.self) { zone in
          Capsule()
            .fill(zone == workout.heartRateZone ? Theme.zones[zone - 1] : Theme.zones[zone - 1].opacity(0.22))
            .frame(height: zone == workout.heartRateZone ? 6 : 4)
        }
      }
      if workout.heartRateZone > 0 {
        TrackedLabel("Zone \(workout.heartRateZone)", color: Theme.zones[workout.heartRateZone - 1])
      }
    }
    .frame(maxWidth: .infinity, alignment: .trailing)
  }
}

/// Two small figures and the pause control; paused, it offers resume and end instead.
struct BottomRow: View {
  @EnvironmentObject private var workout: WorkoutManager
  @State private var confirmEnd = false

  var body: some View {
    if workout.state == .paused {
      HStack(spacing: 10) {
        SmallRound(symbol: "xmark", tint: Theme.danger, filled: false) { confirmEnd = true }
          .accessibilityLabel(Text("End"))
        SmallRound(symbol: "play.fill", tint: Theme.gold, filled: true) { workout.resume() }
          .accessibilityLabel(Text("Resume"))
      }
      .frame(maxWidth: .infinity)
      .confirmationDialog("End workout?", isPresented: $confirmEnd) {
        Button("End and save", role: .destructive) { workout.end() }
        Button("Keep going", role: .cancel) {}
      }
    } else {
      HStack(alignment: .center) {
        if workout.sport?.tracksDistance == true {
          let distance = Format.distance(workout.distanceM)
          SmallFigure(value: distance.0, unit: distance.1, symbol: nil)
        } else {
          SmallFigure(value: "\(Int(workout.energyKcal.rounded()))", unit: "kcal", symbol: nil)
        }
        Spacer()
        SmallRound(symbol: "pause.fill", tint: Theme.gold, filled: true) { workout.pause() }
          .accessibilityLabel(Text("Pause"))
          .disabled(workout.state == .stopped)
        Spacer()
        SmallFigure(value: workout.heartRate > 0 ? "\(Int(workout.heartRate.rounded()))" : "--", unit: nil, symbol: "heart.fill")
      }
    }
  }
}

struct SmallFigure: View {
  let value: String
  let unit: String?
  let symbol: String?
  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 2) {
      Text(value).font(Theme.figure(19)).foregroundStyle(Theme.text)
      if let unit { Text(unit).font(.system(size: 11, weight: .medium)).foregroundStyle(Theme.textFaint) }
      if let symbol { Image(systemName: symbol).font(.system(size: 11)).foregroundStyle(Theme.danger) }
    }
  }
}

struct SmallRound: View {
  let symbol: String
  let tint: Color
  let filled: Bool
  let action: () -> Void
  var body: some View {
    Button(action: action) {
      Image(systemName: symbol)
        .font(.system(size: 17, weight: .bold))
        .foregroundStyle(filled ? Theme.bg : tint)
        .frame(width: 42, height: 42)
        .background(Circle().fill(filled ? tint : Theme.surfaceRaised))
        .overlay(Circle().stroke(tint, lineWidth: filled ? 0 : 1.5))
    }
    .buttonStyle(.plain)
  }
}

/// The route so far as a gold line, with a lavender dot where the athlete is now.
struct RouteTrace: View {
  let points: [CLLocationCoordinate2D]

  var body: some View {
    GeometryReader { geo in
      let projected = project(in: geo.size)
      ZStack {
        if projected.count > 1 {
          Path { path in
            path.move(to: projected[0])
            for p in projected.dropFirst() { path.addLine(to: p) }
          }
          .stroke(Theme.gold, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
          if let last = projected.last {
            Circle().fill(Theme.lume.opacity(0.3)).frame(width: 16, height: 16).position(last)
            Circle().fill(Theme.lume).frame(width: 8, height: 8).position(last)
          }
        } else {
          Text("Waiting for GPS").font(.footnote).foregroundStyle(Theme.textFaint).frame(maxWidth: .infinity, maxHeight: .infinity)
        }
      }
    }
  }

  /// Fits the route into the box, keeping its proportions (longitude scaled by latitude).
  private func project(in size: CGSize) -> [CGPoint] {
    guard points.count > 1 else { return [] }
    let lat0 = points[0].latitude * .pi / 180
    let xs = points.map { $0.longitude * cos(lat0) }
    let ys = points.map { $0.latitude }
    guard let minX = xs.min(), let maxX = xs.max(), let minY = ys.min(), let maxY = ys.max() else { return [] }
    let span = max(maxX - minX, maxY - minY, 0.0002)
    let scale = min(size.width, size.height) / span * 0.9
    let offsetX = (size.width - (maxX - minX) * scale) / 2
    let offsetY = (size.height - (maxY - minY) * scale) / 2
    return zip(xs, ys).map { CGPoint(x: offsetX + ($0 - minX) * scale, y: offsetY + (maxY - $1) * scale) }
  }
}

// MARK: - after the workout

struct SummaryView: View {
  @EnvironmentObject private var workout: WorkoutManager
  let summary: WorkoutSummary

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 8) {
        TrackedLabel("Session complete", color: Theme.gold)
        HStack(spacing: 6) {
          Image(systemName: summary.sport.symbol).foregroundStyle(Theme.gold)
          Text(LocalizedStringKey(summary.sport.name)).font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.text)
        }
        Text(Format.clock(summary.durationSec)).font(Theme.number(44)).foregroundStyle(Theme.text)
        Hairline(color: Theme.gold.opacity(0.7))
        Grid(alignment: .leading, horizontalSpacing: 12, verticalSpacing: 6) {
          if summary.distanceM > 0 {
            let distance = Format.distance(summary.distanceM)
            GridRow { TrackedLabel("Distance"); SmallFigure(value: distance.0, unit: distance.1, symbol: nil) }
            GridRow { TrackedLabel("Avg pace"); SmallFigure(value: Format.pace(secPerKm: summary.durationSec / (summary.distanceM / 1000)).0, unit: Format.pace(secPerKm: nil).1, symbol: nil) }
          }
          if let hr = summary.averageHeartRate {
            GridRow { TrackedLabel("Avg heart rate"); SmallFigure(value: "\(Int(hr.rounded()))", unit: nil, symbol: "heart.fill") }
          }
          GridRow { TrackedLabel("Energy"); SmallFigure(value: "\(Int(summary.energyKcal.rounded()))", unit: "kcal", symbol: nil) }
        }
        Text(summary.saved ? "Saved to Health. It appears in Ascensis on your iPhone." : "This workout could not be saved to Health.")
          .font(.system(size: 12))
          .foregroundStyle(Theme.textFaint)
          .padding(.top, 4)
        Button { workout.dismissSummary() } label: {
          Text("Done").font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.bg).frame(maxWidth: .infinity).padding(.vertical, 10)
            .background(Capsule().fill(Theme.gold))
        }
        .buttonStyle(.plain)
        .padding(.top, 4)
      }
      .padding(.horizontal, 6)
    }
    .background(Theme.bg.ignoresSafeArea())
  }
}
