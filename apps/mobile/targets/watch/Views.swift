import HealthKit
import SwiftUI

private let gold = Color(red: 0.85, green: 0.72, blue: 0.42)

struct RootView: View {
  @EnvironmentObject private var workout: WorkoutManager

  var body: some View {
    if let summary = workout.summary {
      SummaryView(summary: summary)
    } else if workout.isActive || workout.state == .stopped {
      SessionView()
    } else {
      StartView()
    }
  }
}

// MARK: choosing a sport

struct StartView: View {
  @EnvironmentObject private var workout: WorkoutManager
  @State private var askingWhere: WatchSport?

  var body: some View {
    NavigationStack {
      List {
        if let error = workout.errorMessage {
          Text(error).font(.footnote).foregroundStyle(.red)
        }
        ForEach(WatchSport.all) { sport in
          Button {
            if sport.tracksDistance { askingWhere = sport } else { Task { await workout.start(sport, outdoor: false) } }
          } label: {
            Label(LocalizedStringKey(sport.name), systemImage: sport.symbol)
          }
        }
      }
      .navigationTitle("Ascensis")
      .confirmationDialog("Where?", isPresented: Binding(get: { askingWhere != nil }, set: { if !$0 { askingWhere = nil } }), presenting: askingWhere) { sport in
        Button("Outdoor") { Task { await workout.start(sport, outdoor: true) } }
        Button("Indoor") { Task { await workout.start(sport, outdoor: false) } }
      }
    }
    .tint(gold)
  }
}

// MARK: during the workout

struct SessionView: View {
  @EnvironmentObject private var workout: WorkoutManager
  @State private var page = 1

  var body: some View {
    TabView(selection: $page) {
      ControlsView().tag(0)
      MetricsView().tag(1)
    }
    .tabViewStyle(.page)
  }
}

struct MetricsView: View {
  @EnvironmentObject private var workout: WorkoutManager

  var body: some View {
    TimelineView(.periodic(from: .now, by: 1)) { context in
      VStack(alignment: .leading, spacing: 2) {
        Label(LocalizedStringKey(workout.sport?.name ?? "Workout"), systemImage: workout.sport?.symbol ?? "figure.mixed.cardio")
          .font(.footnote)
          .foregroundStyle(gold)
        Text(clock(workout.elapsed(at: context.date)))
          .font(.system(size: 40, weight: .semibold, design: .rounded).monospacedDigit())
          .foregroundStyle(workout.state == .paused ? .secondary : .primary)
        if workout.heartRate > 0 {
          Text("\(Int(workout.heartRate.rounded())) BPM").font(.title3.monospacedDigit())
        }
        if workout.sport?.tracksDistance == true {
          Text(distance(workout.distanceM)).font(.title3.monospacedDigit())
          if let pace = pace(distanceM: workout.distanceM, seconds: workout.elapsed(at: context.date)) {
            Text(pace).font(.footnote.monospacedDigit()).foregroundStyle(.secondary)
          }
        }
        Text("\(Int(workout.energyKcal.rounded())) KCAL").font(.footnote.monospacedDigit()).foregroundStyle(.secondary)
        if workout.state == .paused { Text("PAUSED").font(.footnote).foregroundStyle(gold) }
        if workout.state == .stopped { Text("Saving…").font(.footnote).foregroundStyle(.secondary) }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal)
    }
  }
}

struct ControlsView: View {
  @EnvironmentObject private var workout: WorkoutManager

  var body: some View {
    HStack(spacing: 16) {
      VStack {
        Button { workout.end() } label: { Image(systemName: "xmark") }
          .tint(.red)
          .font(.title2)
        Text("End")
      }
      VStack {
        Button { workout.state == .paused ? workout.resume() : workout.pause() } label: {
          Image(systemName: workout.state == .paused ? "play" : "pause")
        }
        .tint(gold)
        .font(.title2)
        Text(workout.state == .paused ? "Resume" : "Pause")
      }
    }
    .disabled(workout.state == .stopped)
  }
}

// MARK: after the workout

struct SummaryView: View {
  @EnvironmentObject private var workout: WorkoutManager
  let summary: WorkoutSummary

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 6) {
        Label(LocalizedStringKey(summary.sport.name), systemImage: summary.sport.symbol).foregroundStyle(gold)
        Text(clock(summary.durationSec)).font(.title.monospacedDigit())
        if summary.distanceM > 0 { Text(distance(summary.distanceM)) }
        if let hr = summary.averageHeartRate { Text("Avg \(Int(hr.rounded())) BPM") }
        Text("\(Int(summary.energyKcal.rounded())) KCAL")
        Text(summary.saved ? "Saved to Health. It appears in Ascensis on your iPhone." : "This workout could not be saved to Health.")
          .font(.footnote)
          .foregroundStyle(.secondary)
        Button("Done") { workout.dismissSummary() }.tint(gold)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}

// MARK: formatting

private func clock(_ seconds: TimeInterval) -> String {
  let s = Int(seconds)
  return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%d:%02d", s / 60, s % 60)
}

private func distance(_ meters: Double) -> String {
  let formatter = MeasurementFormatter()
  formatter.unitOptions = .naturalScale
  formatter.numberFormatter.maximumFractionDigits = 2
  return formatter.string(from: Measurement(value: meters, unit: UnitLength.meters).converted(to: Locale.current.measurementSystem == .us ? .miles : .kilometers))
}

private func pace(distanceM: Double, seconds: TimeInterval) -> String? {
  let miles = Locale.current.measurementSystem == .us
  let units = distanceM / (miles ? 1609.344 : 1000)
  guard units >= 0.05, seconds > 0 else { return nil }
  let perUnit = Int(seconds / units)
  guard perUnit < 3600 else { return nil }
  return String(format: "%d:%02d /%@", perUnit / 60, perUnit % 60, miles ? "mi" : "km")
}
