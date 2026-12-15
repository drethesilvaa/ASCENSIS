package com.ascensis.wear

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.health.services.client.ExerciseUpdateCallback
import androidx.health.services.client.HealthServices
import androidx.health.services.client.data.Availability
import androidx.health.services.client.data.DataType
import androidx.health.services.client.data.DataTypeAvailability
import androidx.health.services.client.data.ExerciseConfig
import androidx.health.services.client.data.ExerciseLapSummary
import androidx.health.services.client.data.ExerciseState
import androidx.health.services.client.data.ExerciseTrackedStatus
import androidx.health.services.client.data.ExerciseUpdate
import androidx.health.services.client.data.LocationAccuracy
import androidx.health.services.client.endExercise
import androidx.health.services.client.getCapabilities
import androidx.health.services.client.getCurrentExerciseInfo
import androidx.health.services.client.pauseExercise
import androidx.health.services.client.resumeExercise
import androidx.health.services.client.startExercise
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.util.UUID
import kotlin.math.max

enum class Phase { IDLE, STARTING, RUNNING, PAUSED, ENDING }

/** What the heart-rate sensor is doing, so the watch can say why there is no number. */
enum class HeartRateSensor { OK, SEARCHING, NO_CONTACT, DENIED }

data class Summary(
  val sport: WearSport,
  val durationSec: Double,
  val distanceM: Double,
  val averageHeartRate: Double?,
  val energyKcal: Double,
  /** Handed to the Data Layer, which delivers it to the phone when it is in reach. */
  val sent: Boolean,
  val elevationGainM: Double? = null,
  /** Set when the workout followed a saved route. */
  val routeName: String? = null,
  val routeCompleted: Boolean = false,
  /** The route's best time before this workout (to show a new best). */
  val previousBestSec: Double? = null,
)

/** What the watch screen shows. */
data class WorkoutUi(
  val sport: WearSport? = null,
  val phase: Phase = Phase.IDLE,
  /** Epoch ms. */
  val startedAt: Long = 0,
  val heartRate: Double = 0.0,
  val distanceM: Double = 0.0,
  val energyKcal: Double = 0.0,
  /** Active (unpaused) time at [checkpointAt], from Health Services. */
  val activeMsAtCheckpoint: Long = 0,
  val checkpointAt: Long = 0,
  /** Pace over the last 30 s, seconds per km; null when standing still or without distance. */
  val currentPaceSecPerKm: Double? = null,
  /** The route so far (latitude, longitude), thinned to stay light enough to draw. */
  val route: List<Pair<Double, Double>> = emptyList(),
  /** Climb so far, metres: the barometer through Health Services, else GPS altitude (3 m hysteresis, like the phone). */
  val elevationGainM: Double = 0.0,
  /** Following a saved route: the route, metres covered along it (by position, not by distance run), whether off it, whether done. */
  val plannedRoute: SavedRoute? = null,
  val routeTotalM: Double = 0.0,
  val routeAlongM: Double = 0.0,
  val offRoute: Boolean = false,
  val routeCompleted: Boolean = false,
  /** For heart-rate zones: 220 − age from the Ascensis profile (sent by the phone), else a common default. */
  val maxHeartRate: Double = ExerciseService.DEFAULT_MAX_HEART_RATE,
  /** The workout records with GPS (outdoor). */
  val outdoor: Boolean = false,
  val heartRateSensor: HeartRateSensor = HeartRateSensor.SEARCHING,
  val summary: Summary? = null,
  val error: String? = null,
) {
  val isActive get() = phase != Phase.IDLE

  /** Distance is recorded: always for run/walk/ride, for field sports only outdoors. */
  val tracksDistance get() = sport?.tracksDistance == true || (sport?.outdoorTracking == true && outdoor)

  val routeRemainingM: Double? get() = plannedRoute?.let { max(0.0, routeTotalM - routeAlongM) }

  /** Heart-rate zone 1–5 (50/60/70/80/90 % of max), 0 below zone 1. */
  val heartRateZone: Int
    get() {
      if (heartRate <= 0) return 0
      val share = heartRate / maxHeartRate
      return when {
        share >= 0.9 -> 5
        share >= 0.8 -> 4
        share >= 0.7 -> 3
        share >= 0.6 -> 2
        share >= 0.5 -> 1
        else -> 0
      }
    }

  /** Average pace so far, seconds per km. */
  fun averagePaceSecPerKm(now: Long = System.currentTimeMillis()): Double? =
    if (distanceM < 50) null else elapsedMs(now) / 1000.0 / (distanceM / 1000)

  /** Active time so far. */
  fun elapsedMs(now: Long = System.currentTimeMillis()): Long =
    if (phase == Phase.RUNNING && checkpointAt > 0) activeMsAtCheckpoint + (now - checkpointAt) else activeMsAtCheckpoint
}

/**
 * Runs one workout at a time with Health Services' ExerciseClient.
 *
 * The workout is started here from the sport list or by the phone (which opens
 * the watch app with a deep link), and streams live numbers to the phone so it
 * can show them and pause, resume or end it. When it ends, the whole workout
 * (heart rate, route, pauses) goes to the phone as a Data Layer item; the phone
 * writes it to Health Connect, tagged with its Ascensis type, and the regular
 * Health Connect sync imports it from there, so it is logged once.
 */
class ExerciseService : LifecycleService() {
  companion object {
    private const val TAG = "AscensisWear"
    private const val ACTION_START = "com.ascensis.wear.START"
    private const val EXTRA_TYPE = "typeKey"
    private const val EXTRA_OUTDOOR = "outdoor"
    private const val EXTRA_ROUTE = "routeId"
    private const val CHANNEL = "workout"
    private const val NOTIFICATION_ID = 7
    private const val PREFS = "ascensis.workout"
    private const val PROFILE_PREFS = "ascensis.profile"
    const val DEFAULT_MAX_HEART_RATE = 190.0
    /** Under this a workout earns no XP (paid per minute) and the sensor has barely started: the watch asks before saving it. */
    const val SHORT_WORKOUT_SEC = 60
    /** Points kept for drawing the route on the watch (the full route goes to the phone). */
    private const val DRAWN_ROUTE_POINTS = 600
    /** How often the live route goes to the phone: the whole drawn route, a few kB, so a phone that missed messages catches up. */
    private const val ROUTE_SEND_MS = 5_000L
    /** Same accuracy bar as routes recorded on the phone (engine LIVE_MAX_ACCURACY_M). */
    private const val MAX_ACCURACY_M = 50.0
    /** Off the route for 3 fixes in a row past 40 m: one buzz. Back on it for 3 fixes inside 25 m: another (as on Apple Watch). */
    private const val OFF_ROUTE_M = 40.0
    private const val BACK_ON_ROUTE_M = 25.0
    /** GPS altitude is used for the climb only when its vertical error is at most this. */
    private const val MAX_VERTICAL_ERROR_M = 25.0

    private val state = MutableStateFlow(WorkoutUi())
    val ui: StateFlow<WorkoutUi> = state

    @Volatile
    var instance: ExerciseService? = null
      private set

    /** `route`: a saved route to follow (always recorded outdoors, with GPS). */
    fun start(context: Context, sport: WearSport, outdoor: Boolean, route: SavedRoute? = null) {
      if (state.value.isActive) return
      RecentSports.used(context, sport.typeKey)
      state.update { WorkoutUi(sport = sport, phase = Phase.STARTING, maxHeartRate = it.maxHeartRate) }
      val intent = Intent(context, ExerciseService::class.java).setAction(ACTION_START).putExtra(EXTRA_TYPE, sport.typeKey)
        .putExtra(EXTRA_OUTDOOR, outdoor || route != null).putExtra(EXTRA_ROUTE, route?.id)
      ContextCompat.startForegroundService(context, intent)
    }

    /** Picks up a workout Health Services kept running after this app's process was killed. */
    fun recover(context: Context) {
      if (state.value.isActive) return
      try {
        context.startService(Intent(context, ExerciseService::class.java))
      } catch (e: Exception) {
        Log.d(TAG, "recover: ${e.message}")
      }
    }

    fun dismissSummary() = state.update { it.copy(summary = null, error = null) }

    fun failed(message: String) = state.update { WorkoutUi(error = message, maxHeartRate = it.maxHeartRate) }

    /** The phone sends 220 − age from the athlete's Ascensis profile; kept for later workouts. */
    fun setMaxHeartRate(context: Context, bpm: Double) {
      if (bpm !in 100.0..230.0) return
      context.getSharedPreferences(PROFILE_PREFS, MODE_PRIVATE).edit().putFloat("maxHeartRate", bpm.toFloat()).apply()
      state.update { it.copy(maxHeartRate = bpm) }
    }

    fun loadProfile(context: Context) {
      val stored = context.getSharedPreferences(PROFILE_PREFS, MODE_PRIVATE).getFloat("maxHeartRate", DEFAULT_MAX_HEART_RATE.toFloat()).toDouble()
      state.update { it.copy(maxHeartRate = stored) }
    }
  }

  private val client by lazy { HealthServices.getClient(this).exerciseClient }
  private val prefs by lazy { getSharedPreferences(PREFS, MODE_PRIVATE) }

  private var sessionId: String? = null
  private var outdoor = false
  private var averageHeartRate: Double? = null
  private val heartRates = ArrayList<Pair<Long, Double>>()
  private val route = ArrayList<JSONArray>()
  private val pauses = ArrayList<LongArray>()
  /** Distance readings of the last 30 s, for the current pace. */
  private val distanceHistory = ArrayDeque<Pair<Long, Double>>()
  private var pausedAt: Long? = null
  private var endRequestedAt: Long? = null
  private var finishing = false
  /** The athlete dropped a too-short workout: nothing is sent to the phone. */
  private var discarding = false
  private var lastSentAt = 0L
  /** The drawn route last sent to the phone, and when (it goes at most every ROUTE_SEND_MS). */
  private var sentRoute: List<Pair<Double, Double>>? = null
  private var routeSentAt = 0L
  private var callbackSet = false
  private var guide: RouteGuide? = null
  private var offFixes = 0
  private var onFixes = 0
  /** Health Services measures the climb (barometer); otherwise it comes from GPS altitude. */
  private var barometricClimb = false
  private var climbBase: Double? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
  }

  override fun onDestroy() {
    if (instance === this) instance = null
    super.onDestroy()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    super.onStartCommand(intent, flags, startId)
    if (intent?.action == ACTION_START) {
      val sport = WearSport.forTypeKey(intent.getStringExtra(EXTRA_TYPE))
      val outdoor = intent.getBooleanExtra(EXTRA_OUTDOOR, false)
      if (sport == null) {
        stopSelf()
        return START_NOT_STICKY
      }
      val gps = outdoor && sport.hasOutdoorChoice && granted(Manifest.permission.ACCESS_FINE_LOCATION)
      if (!goForeground(sport, gps)) return START_NOT_STICKY
      RouteStore.load(this)
      val route = RouteStore.route(intent.getStringExtra(EXTRA_ROUTE))?.takeIf { gps && sameRouteFamily(it.typeKey, sport.typeKey) }
      lifecycleScope.launch { startWorkout(sport, gps, route) }
    } else {
      lifecycleScope.launch { recoverWorkout(startId) }
    }
    return START_STICKY
  }

  // region starting

  private suspend fun startWorkout(sport: WearSport, gpsWanted: Boolean, route: SavedRoute?) {
    reset()
    try {
      val current = client.getCurrentExerciseInfo()
      if (current.exerciseTrackedStatus == ExerciseTrackedStatus.OTHER_APP_IN_PROGRESS) {
        return fail(getString(R.string.error_other_app))
      }
      val capabilities = client.getCapabilities()
      val supported = if (sport.exerciseType in capabilities.supportedExerciseTypes) {
        capabilities.getExerciseTypeCapabilities(sport.exerciseType).supportedDataTypes
      } else {
        emptySet()
      }
      val gps = gpsWanted && DataType.LOCATION in supported
      // Without the heart-rate permission the workout still records time, energy and distance.
      val heartAllowed = granted(heartRatePermission)
      val wanted = buildSet {
        if (heartAllowed) {
          add(DataType.HEART_RATE_BPM)
          add(DataType.HEART_RATE_BPM_STATS)
        }
        add(DataType.CALORIES_TOTAL)
        if (sport.tracksDistance || gps) add(DataType.DISTANCE_TOTAL)
        if (gps) add(DataType.LOCATION)
        if (gps) add(DataType.ELEVATION_GAIN_TOTAL)
      }.filter { it in supported }.toSet()
      barometricClimb = DataType.ELEVATION_GAIN_TOTAL in wanted
      val config = ExerciseConfig.builder(sport.exerciseType)
        .setDataTypes(wanted)
        .setIsAutoPauseAndResumeEnabled(false)
        .setIsGpsEnabled(gps)
        .build()
      setCallback()
      client.startExercise(config)
      outdoor = gps
      val id = UUID.randomUUID().toString()
      sessionId = id
      prefs.edit().putString("sessionId", id).putString("typeKey", sport.typeKey).putBoolean("outdoor", gps)
        .putString("routeId", route?.takeIf { gps }?.id).putBoolean("barometricClimb", barometricClimb).apply()
      state.update { it.copy(heartRateSensor = if (heartAllowed) HeartRateSensor.SEARCHING else HeartRateSensor.DENIED, sport = sport, outdoor = gps, phase = Phase.RUNNING, startedAt = System.currentTimeMillis(), checkpointAt = System.currentTimeMillis()) }
      follow(route?.takeIf { gps })
      sendState("running")
      sendMetrics(force = true)
    } catch (e: Exception) {
      Log.w(TAG, "start failed", e)
      fail(e.message ?: getString(R.string.error_start))
    }
  }

  /**
   * `startId`: stopping uses it, so a start that arrived meanwhile (the phone's deep link right
   * after launch) keeps the service; a plain stopSelf() would cancel that workout's start.
   */
  private suspend fun recoverWorkout(startId: Int) {
    if (state.value.isActive) return
    try {
      val info = client.getCurrentExerciseInfo()
      if (info.exerciseTrackedStatus != ExerciseTrackedStatus.OWNED_EXERCISE_IN_PROGRESS) {
        stopSelf(startId)
        return
      }
      val sport = WearSport.forTypeKey(prefs.getString("typeKey", null))
        ?: WearSport.all.firstOrNull { it.exerciseType == info.exerciseType }
        ?: WearSport.all.last()
      reset()
      sessionId = prefs.getString("sessionId", null) ?: UUID.randomUUID().toString()
      outdoor = prefs.getBoolean("outdoor", false)
      barometricClimb = prefs.getBoolean("barometricClimb", false)
      if (!goForeground(sport, outdoor)) return
      // Heart rate and route samples from before the restart are not recovered; the totals are.
      // Route guidance starts again from the next fix (the guide finds its place on the route).
      state.update { it.copy(sport = sport, outdoor = outdoor, phase = Phase.RUNNING, heartRateSensor = if (granted(heartRatePermission)) HeartRateSensor.SEARCHING else HeartRateSensor.DENIED) }
      RouteStore.load(this)
      follow(RouteStore.route(prefs.getString("routeId", null)))
      setCallback()
    } catch (e: Exception) {
      Log.w(TAG, "recover failed", e)
      stopSelf(startId)
    }
  }

  private fun setCallback() {
    if (callbackSet) return
    client.setUpdateCallback(ContextCompat.getMainExecutor(this), callback)
    callbackSet = true
  }

  private fun reset() {
    sessionId = null
    averageHeartRate = null
    heartRates.clear()
    route.clear()
    pauses.clear()
    distanceHistory.clear()
    pausedAt = null
    endRequestedAt = null
    finishing = false
    discarding = false
    lastSentAt = 0
    sentRoute = null
    routeSentAt = 0
    guide = null
    offFixes = 0
    onFixes = 0
    barometricClimb = false
    climbBase = null
  }

  private fun follow(route: SavedRoute?) {
    guide = route?.let { RouteGuide.of(it) }
    offFixes = 0
    onFixes = 0
    state.update {
      it.copy(plannedRoute = route.takeIf { guide != null }, routeTotalM = guide?.totalM ?: 0.0, routeAlongM = 0.0, offRoute = false, routeCompleted = false)
    }
  }

  private fun fail(message: String) {
    failed(message)
    lifecycleScope.launch { PhoneLink.send(this@ExerciseService, Paths.ERROR, JSONObject().put("message", message)) }
    stopWorking()
  }

  // endregion

  // region controls (from the watch screen or the phone)

  fun pause() = lifecycleScope.launch { runCatching { client.pauseExercise() }.onFailure { Log.w(TAG, "pause", it) } }

  fun resume() = lifecycleScope.launch { runCatching { client.resumeExercise() }.onFailure { Log.w(TAG, "resume", it) } }

  fun end() = lifecycleScope.launch {
    if (endRequestedAt == null) endRequestedAt = System.currentTimeMillis()
    state.update { it.copy(phase = Phase.ENDING) }
    sendState("stopping")
    runCatching { client.endExercise() }.onFailure { Log.w(TAG, "end", it) }
  }

  /** Ends the workout without saving it (offered for a workout too short to count). */
  fun discard() {
    discarding = true
    end()
  }

  /** The phone asks after a relaunch so it can show a workout already in progress. */
  fun ping() = sendMetrics(force = true)

  // endregion

  // region updates

  private val callback = object : ExerciseUpdateCallback {
    override fun onExerciseUpdateReceived(update: ExerciseUpdate) = handle(update)
    override fun onLapSummaryReceived(lapSummary: ExerciseLapSummary) {}
    override fun onRegistered() {}
    override fun onRegistrationFailed(throwable: Throwable) {
      Log.w(TAG, "callback registration failed", throwable)
    }
    override fun onAvailabilityChanged(dataType: DataType<*, *>, availability: Availability) {
      if (dataType != DataType.HEART_RATE_BPM) return
      val sensor = when (availability) {
        DataTypeAvailability.AVAILABLE -> HeartRateSensor.OK
        DataTypeAvailability.ACQUIRING -> HeartRateSensor.SEARCHING
        DataTypeAvailability.UNAVAILABLE_DEVICE_OFF_BODY, DataTypeAvailability.UNAVAILABLE -> HeartRateSensor.NO_CONTACT
        else -> return
      }
      state.update { if (it.heartRateSensor == HeartRateSensor.DENIED) it else it.copy(heartRateSensor = sensor) }
    }
  }

  private fun handle(update: ExerciseUpdate) {
    val now = System.currentTimeMillis()
    val boot = Instant.ofEpochMilli(now - SystemClock.elapsedRealtime())
    val metrics = update.latestMetrics
    val beats = metrics.getData(DataType.HEART_RATE_BPM)
    for (point in beats) heartRates += point.getTimeInstant(boot).toEpochMilli() to point.value
    metrics.getData(DataType.HEART_RATE_BPM_STATS)?.let { averageHeartRate = it.average }
    val drawn = ArrayList<Pair<Double, Double>>()
    for (point in metrics.getData(DataType.LOCATION)) {
      val accuracy = (point.accuracy as? LocationAccuracy)?.horizontalPositionErrorMeters
      if (accuracy != null && (accuracy < 0 || accuracy > MAX_ACCURACY_M)) continue
      if (pausedAt != null) continue
      val altitude = point.value.altitude.takeIf { !it.isNaN() && it != Double.MAX_VALUE }
      if (!barometricClimb && altitude != null) trackClimb(altitude, (point.accuracy as? LocationAccuracy)?.verticalPositionErrorMeters)
      guideAlong(point.value.latitude, point.value.longitude)
      drawn += point.value.latitude to point.value.longitude
      route += JSONArray().put(point.getTimeInstant(boot).toEpochMilli()).put(point.value.latitude).put(point.value.longitude).put(altitude ?: JSONObject.NULL).put(accuracy ?: JSONObject.NULL)
    }

    val exerciseState = update.exerciseStateInfo.state
    state.update { ui ->
      var next = ui
      beats.lastOrNull()?.let { next = next.copy(heartRate = it.value) }
      metrics.getData(DataType.CALORIES_TOTAL)?.let { next = next.copy(energyKcal = it.total) }
      metrics.getData(DataType.DISTANCE_TOTAL)?.let { next = next.copy(distanceM = it.total) }
      if (barometricClimb) metrics.getData(DataType.ELEVATION_GAIN_TOTAL)?.let { next = next.copy(elevationGainM = it.total) }
      if (drawn.isNotEmpty()) {
        var points = next.route + drawn
        // Drawing only: keep it light by dropping every other point.
        if (points.size > DRAWN_ROUTE_POINTS) points = points.filterIndexed { i, _ -> i % 2 == 0 || i == points.lastIndex }
        next = next.copy(route = points)
      }
      update.startTime?.let { next = next.copy(startedAt = it.toEpochMilli()) }
      update.activeDurationCheckpoint?.let { next = next.copy(activeMsAtCheckpoint = it.activeDuration.toMillis(), checkpointAt = it.time.toEpochMilli()) }
      next = next.copy(currentPaceSecPerKm = currentPace(now, next.distanceM, exerciseState == ExerciseState.ACTIVE, next.currentPaceSecPerKm))
      when {
        exerciseState.isEnded || exerciseState.isEnding -> next.copy(phase = Phase.ENDING)
        exerciseState.isPaused -> next.copy(phase = Phase.PAUSED)
        exerciseState == ExerciseState.ACTIVE -> next.copy(phase = Phase.RUNNING)
        else -> next
      }
    }

    when {
      exerciseState.isEnded -> finish(update)
      exerciseState.isPaused && pausedAt == null -> {
        pausedAt = now
        sendState("paused")
        sendMetrics(force = true)
      }
      exerciseState == ExerciseState.ACTIVE && pausedAt != null -> {
        pauses += longArrayOf(pausedAt!!, now)
        pausedAt = null
        sendState("running")
        sendMetrics(force = true)
      }
      else -> sendMetrics()
    }
  }

  /** Following a route: progress only moves forward (from fixes on the route), off-route and back-on buzzes, and a finish buzz. */
  private fun guideAlong(lat: Double, lng: Double) {
    val guide = guide ?: return
    val ui = state.value
    if (ui.routeCompleted) return
    val fix = guide.locate(lat, lng)
    if (fix.offM > OFF_ROUTE_M) {
      offFixes += 1
      onFixes = 0
    } else if (fix.offM < BACK_ON_ROUTE_M) {
      onFixes += 1
      offFixes = 0
    }
    // Only a fix on the route moves progress, so a GPS jump (or a shortcut) never counts ground not run.
    val along = if (fix.offM <= OFF_ROUTE_M) max(ui.routeAlongM, fix.alongM) else ui.routeAlongM
    var off = ui.offRoute
    if (!off && offFixes >= 3) {
      off = true
      buzz(longArrayOf(0, 120, 90, 120, 90, 120))
    } else if (off && onFixes >= 3) {
      off = false
      buzz(longArrayOf(0, 80))
    }
    // Finished: near the end of the route having covered most of it.
    val done = guide.totalM - along < 40 && ui.distanceM >= guide.totalM * 0.9
    if (done) buzz(longArrayOf(0, 400, 150, 400))
    state.update { it.copy(routeAlongM = along, offRoute = off && !done, routeCompleted = done) }
  }

  /** Climb from GPS altitude with a 3 m hysteresis band (the phone's rule), when there is no barometer. */
  private fun trackClimb(altitude: Double, verticalError: Double?) {
    if (verticalError == null || verticalError.isNaN() || verticalError < 0 || verticalError > MAX_VERTICAL_ERROR_M) return
    val base = climbBase
    if (base != null && altitude >= base) {
      if (altitude - base >= 3) {
        state.update { it.copy(elevationGainM = it.elevationGainM + (altitude - base)) }
        climbBase = altitude
      }
    } else {
      climbBase = altitude
    }
  }

  private fun buzz(pattern: LongArray) {
    val vibrator = if (Build.VERSION.SDK_INT >= 31) getSystemService(VibratorManager::class.java)?.defaultVibrator else @Suppress("DEPRECATION") getSystemService(Vibrator::class.java)
    runCatching { vibrator?.vibrate(VibrationEffect.createWaveform(pattern, -1)) }
  }

  /** Pace over the last 30 s of distance readings, as on Apple Watch. */
  private fun currentPace(now: Long, distanceM: Double, running: Boolean, previous: Double?): Double? {
    distanceHistory.addLast(now to distanceM)
    while (distanceHistory.isNotEmpty() && now - distanceHistory.first().first > 30_000) distanceHistory.removeFirst()
    val first = distanceHistory.firstOrNull() ?: return previous
    if (!running || now - first.first < 10_000) return previous
    val meters = distanceM - first.second
    return if (meters >= 15) (now - first.first) / 1000.0 / (meters / 1000) else null
  }

  private fun finish(update: ExerciseUpdate) {
    if (finishing) return
    finishing = true
    val ui = state.value
    if (discarding) {
      state.value = WorkoutUi(maxHeartRate = ui.maxHeartRate)
      prefs.edit().clear().apply()
      stopWorking()
      return
    }
    val sport = ui.sport ?: WearSport.all.last()
    val endedAt = endRequestedAt ?: System.currentTimeMillis()
    pausedAt?.let { pauses += longArrayOf(it, endedAt) }
    pausedAt = null
    val activeMs = update.activeDurationCheckpoint?.activeDuration?.toMillis() ?: ui.elapsedMs(endedAt)
    val id = sessionId ?: UUID.randomUUID().toString()
    val workout = JSONObject()
      .put("sessionId", id)
      .put("typeKey", sport.typeKey)
      .put("healthConnect", sport.healthConnect)
      .put("startedAt", ui.startedAt)
      .put("endedAt", endedAt)
      .put("durationSec", activeMs / 1000.0)
      .put("distanceM", ui.distanceM)
      .put("energyKcal", ui.energyKcal)
      .put("averageHeartRate", averageHeartRate ?: JSONObject.NULL)
      .put("outdoor", outdoor)
      .put("heartRate", JSONArray().apply { for ((t, bpm) in heartRates) put(JSONArray().put(t).put(bpm)) })
      .put("route", JSONArray(route))
      .put("pauses", JSONArray().apply { for (p in pauses) put(JSONArray().put(p[0]).put(p[1])) })
      .put("elevationGainM", if (ui.elevationGainM > 0) ui.elevationGainM else JSONObject.NULL)
      // The saved route followed: the phone tags the Health Connect session with it, so the import counts an attempt.
      .put("routeId", ui.plannedRoute?.id ?: JSONObject.NULL)
    lifecycleScope.launch {
      val sent = PhoneLink.putWorkout(this@ExerciseService, id, workout)
      val summary = Summary(
        sport, activeMs / 1000.0, ui.distanceM, averageHeartRate, ui.energyKcal, sent,
        elevationGainM = ui.elevationGainM.takeIf { it > 0 },
        routeName = ui.plannedRoute?.name,
        routeCompleted = ui.routeCompleted,
        previousBestSec = ui.plannedRoute?.bestSec,
      )
      state.value = WorkoutUi(summary = summary, maxHeartRate = ui.maxHeartRate)
      prefs.edit().clear().apply()
      stopWorking()
    }
  }

  private fun stopWorking() {
    if (callbackSet) {
      runCatching { client.clearUpdateCallbackAsync(callback) }
      callbackSet = false
    }
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  // endregion

  // region phone

  /** Live numbers for the phone, at most once a second unless forced. Same shape as the Apple Watch app's. */
  private fun sendMetrics(force: Boolean = false) {
    val ui = state.value
    val sport = ui.sport ?: return
    if (ui.phase != Phase.RUNNING && ui.phase != Phase.PAUSED) return
    val now = System.currentTimeMillis()
    if (!force && now - lastSentAt < 1000) return
    lastSentAt = now
    val body = JSONObject()
      .put("typeKey", sport.typeKey)
      .put("state", if (ui.phase == Phase.PAUSED) "paused" else "running")
      .put("startedAt", ui.startedAt)
      .put("elapsedSec", ui.elapsedMs(now) / 1000.0)
      .put("heartRate", ui.heartRate)
      .put("distanceM", ui.distanceM)
      .put("energyKcal", ui.energyKcal)
      .put("tracksDistance", ui.tracksDistance)
    // The route so far as an encoded polyline: when it has changed, and always on a forced send (a phone ping, pause or resume).
    if (ui.route.size > 1 && (force || (ui.route !== sentRoute && now - routeSentAt >= ROUTE_SEND_MS))) {
      body.put("route", encodePolyline(ui.route))
      sentRoute = ui.route
      routeSentAt = now
    }
    lifecycleScope.launch { PhoneLink.send(this@ExerciseService, Paths.METRICS, body) }
  }

  private fun sendState(name: String) {
    val body = JSONObject().put("state", name).put("startedAt", state.value.startedAt)
    lifecycleScope.launch { PhoneLink.send(this@ExerciseService, Paths.STATE, body) }
  }

  // endregion

  // region foreground

  /** Wear OS 6 (API 36) replaced BODY_SENSORS with the Health Connect-style permission (same rule as MainActivity). */
  private val heartRatePermission get() = if (Build.VERSION.SDK_INT >= 36) "android.permission.health.READ_HEART_RATE" else Manifest.permission.BODY_SENSORS

  private fun granted(permission: String) = ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

  private fun goForeground(sport: WearSport, location: Boolean): Boolean {
    val manager = getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(NotificationChannel(CHANNEL, getString(R.string.channel_workout), NotificationManager.IMPORTANCE_DEFAULT))
    val open = PendingIntent.getActivity(
      this, 0,
      Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val name = getString(sport.name)
    val builder = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.ic_workout)
      .setContentTitle(getString(R.string.app_name))
      .setContentText(name)
      .setCategory(NotificationCompat.CATEGORY_WORKOUT)
      .setOngoing(true)
      .setSilent(true)
      .setContentIntent(open)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
    OngoingActivity.Builder(applicationContext, NOTIFICATION_ID, builder)
      .setStaticIcon(R.drawable.ic_workout)
      .setTouchIntent(open)
      .setStatus(Status.Builder().addTemplate(name).build())
      .build()
      .apply(applicationContext)
    return try {
      when {
        Build.VERSION.SDK_INT >= 34 -> {
          var type = ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH
          if (location) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
          ServiceCompat.startForeground(this, NOTIFICATION_ID, builder.build(), type)
        }
        location -> ServiceCompat.startForeground(this, NOTIFICATION_ID, builder.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        else -> startForeground(NOTIFICATION_ID, builder.build())
      }
      true
    } catch (e: Exception) {
      // Missing sensor permission, or started from the background (Android 12+).
      Log.w(TAG, "startForeground failed", e)
      failed(getString(R.string.error_permissions))
      stopSelf()
      false
    }
  }

  // endregion
}
