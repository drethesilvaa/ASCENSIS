package com.ascensis.wear

import androidx.annotation.StringRes
import androidx.health.services.client.data.ExerciseType

/**
 * The sports the watch can record, the same list as the Apple Watch app.
 *
 * `typeKey` is an Ascensis activity type key (packages/engine/src/config/activities.ts).
 * `exerciseType` is what Health Services records with; `healthConnect` is the
 * Health Connect exercise type the phone saves the workout as, one of that
 * Ascensis type's `healthConnectTypes` where the engine has one. The phone also
 * tags the record with `typeKey`, so it always imports back as the same sport.
 * Kept in step with modules/ascensis-watch/sports.ts by test/watch-sports.test.ts.
 */
data class WearSport(
  val typeKey: String,
  @param:StringRes val name: Int,
  val exerciseType: ExerciseType,
  val healthConnect: String,
  /** Outdoor sessions of this sport record a GPS route and distance. */
  val tracksDistance: Boolean,
  /**
   * Field sports (football, rugby): indoors they record like any gym sport, but an outdoor
   * session also turns on GPS, so distance covered and the route are recorded.
   */
  val outdoorTracking: Boolean = false,
) {
  companion object {
    val all: List<WearSport> = listOf(
      WearSport(typeKey = "running", name = R.string.sport_running, exerciseType = ExerciseType.RUNNING, healthConnect = "RUNNING", tracksDistance = true),
      WearSport(typeKey = "walking", name = R.string.sport_walking, exerciseType = ExerciseType.WALKING, healthConnect = "WALKING", tracksDistance = true),
      WearSport(typeKey = "cycling", name = R.string.sport_cycling, exerciseType = ExerciseType.BIKING, healthConnect = "BIKING", tracksDistance = true),
      WearSport(typeKey = "football", name = R.string.sport_football, exerciseType = ExerciseType.SOCCER, healthConnect = "SOCCER", tracksDistance = false, outdoorTracking = true),
      WearSport(typeKey = "basketball", name = R.string.sport_basketball, exerciseType = ExerciseType.BASKETBALL, healthConnect = "BASKETBALL", tracksDistance = false),
      WearSport(typeKey = "strength_training", name = R.string.sport_strength_training, exerciseType = ExerciseType.STRENGTH_TRAINING, healthConnect = "STRENGTH_TRAINING", tracksDistance = false),
      WearSport(typeKey = "hiit", name = R.string.sport_hiit, exerciseType = ExerciseType.HIGH_INTENSITY_INTERVAL_TRAINING, healthConnect = "HIGH_INTENSITY_INTERVAL_TRAINING", tracksDistance = false),
      WearSport(typeKey = "tennis", name = R.string.sport_tennis, exerciseType = ExerciseType.TENNIS, healthConnect = "TENNIS", tracksDistance = false),
      WearSport(typeKey = "padel", name = R.string.sport_padel, exerciseType = ExerciseType.RACQUETBALL, healthConnect = "RACQUETBALL", tracksDistance = false),
      WearSport(typeKey = "bjj", name = R.string.sport_bjj, exerciseType = ExerciseType.MARTIAL_ARTS, healthConnect = "MARTIAL_ARTS", tracksDistance = false),
      WearSport(typeKey = "martial_arts", name = R.string.sport_martial_arts, exerciseType = ExerciseType.BOXING, healthConnect = "BOXING", tracksDistance = false),
      WearSport(typeKey = "volleyball", name = R.string.sport_volleyball, exerciseType = ExerciseType.VOLLEYBALL, healthConnect = "VOLLEYBALL", tracksDistance = false),
      WearSport(typeKey = "rugby", name = R.string.sport_rugby, exerciseType = ExerciseType.RUGBY, healthConnect = "RUGBY", tracksDistance = false, outdoorTracking = true),
      WearSport(typeKey = "handball", name = R.string.sport_handball, exerciseType = ExerciseType.HANDBALL, healthConnect = "HANDBALL", tracksDistance = false),
      WearSport(typeKey = "rowing", name = R.string.sport_rowing, exerciseType = ExerciseType.ROWING, healthConnect = "ROWING", tracksDistance = false),
      WearSport(typeKey = "climbing", name = R.string.sport_climbing, exerciseType = ExerciseType.ROCK_CLIMBING, healthConnect = "ROCK_CLIMBING", tracksDistance = false),
      WearSport(typeKey = "yoga", name = R.string.sport_yoga, exerciseType = ExerciseType.YOGA, healthConnect = "YOGA", tracksDistance = false),
      // The engine has no Health Connect type for mobility; the Ascensis tag brings it back as mobility, not stretching.
      WearSport(typeKey = "mobility", name = R.string.sport_mobility, exerciseType = ExerciseType.STRETCHING, healthConnect = "STRETCHING", tracksDistance = false),
      WearSport(typeKey = "core_training", name = R.string.sport_core_training, exerciseType = ExerciseType.PILATES, healthConnect = "PILATES", tracksDistance = false),
      WearSport(typeKey = "other_sport", name = R.string.sport_other_sport, exerciseType = ExerciseType.WORKOUT, healthConnect = "OTHER_WORKOUT", tracksDistance = false),
    )

    fun forTypeKey(key: String?): WearSport? = all.firstOrNull { it.typeKey == key }

    /** Sports timed from the first second count down 3-2-1; the others start at once (engine COUNTDOWN_ACTIVITY_TYPES, same set as the Apple Watch). */
    val countdownTypeKeys: Set<String> = setOf("running", "cycling", "rowing", "hiit")
  }

  /** The sport offers the outdoor / indoor choice (GPS outdoors). */
  val hasOutdoorChoice: Boolean get() = tracksDistance || outdoorTracking

  val countsDown: Boolean get() = typeKey in countdownTypeKeys
}
