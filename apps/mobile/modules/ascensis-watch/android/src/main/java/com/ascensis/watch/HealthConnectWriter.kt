package com.ascensis.watch

import android.content.Context
import android.util.Log
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseRoute
import androidx.health.connect.client.records.ExerciseSegment
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.units.Energy
import androidx.health.connect.client.units.Length
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId

/**
 * Saves a workout recorded on Wear OS to Health Connect.
 *
 * Health Services on the watch does not write to Health Connect, so the phone
 * does it: an exercise session (with its GPS route and pauses) plus the heart
 * rate, distance and active calories recorded during it. Every record's
 * `clientRecordId` starts with `ascensis-watch:<typeKey>:<sessionId>`, which
 * makes a repeated write replace rather than duplicate, and tells the Health
 * Connect import (src/services/health/provider.android.ts) which Ascensis type
 * the session is, since several sports share a Health Connect type. A session
 * that followed a saved route ends in `:route:<routeId>` (Health Connect has no
 * free metadata), so the import counts it as an attempt at that route.
 */
internal object HealthConnectWriter {
  private const val TAG = "AscensisWatch"
  const val TAG_PREFIX = "ascensis-watch:"
  private val UUID_PATTERN = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

  data class Result(val saved: Boolean, val recordId: String?)

  /** Health Connect exercise types the watch app uses (wear/.../Sports.kt `healthConnect`). */
  val EXERCISE_TYPES: Map<String, Int> = mapOf(
    "RUNNING" to ExerciseSessionRecord.EXERCISE_TYPE_RUNNING,
    "WALKING" to ExerciseSessionRecord.EXERCISE_TYPE_WALKING,
    "BIKING" to ExerciseSessionRecord.EXERCISE_TYPE_BIKING,
    "SOCCER" to ExerciseSessionRecord.EXERCISE_TYPE_SOCCER,
    "BASKETBALL" to ExerciseSessionRecord.EXERCISE_TYPE_BASKETBALL,
    "STRENGTH_TRAINING" to ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING,
    "HIGH_INTENSITY_INTERVAL_TRAINING" to ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING,
    "TENNIS" to ExerciseSessionRecord.EXERCISE_TYPE_TENNIS,
    "RACQUETBALL" to ExerciseSessionRecord.EXERCISE_TYPE_RACQUETBALL,
    "MARTIAL_ARTS" to ExerciseSessionRecord.EXERCISE_TYPE_MARTIAL_ARTS,
    "BOXING" to ExerciseSessionRecord.EXERCISE_TYPE_BOXING,
    "VOLLEYBALL" to ExerciseSessionRecord.EXERCISE_TYPE_VOLLEYBALL,
    "RUGBY" to ExerciseSessionRecord.EXERCISE_TYPE_RUGBY,
    "HANDBALL" to ExerciseSessionRecord.EXERCISE_TYPE_HANDBALL,
    "ROWING" to ExerciseSessionRecord.EXERCISE_TYPE_ROWING,
    "ROCK_CLIMBING" to ExerciseSessionRecord.EXERCISE_TYPE_ROCK_CLIMBING,
    "YOGA" to ExerciseSessionRecord.EXERCISE_TYPE_YOGA,
    "STRETCHING" to ExerciseSessionRecord.EXERCISE_TYPE_STRETCHING,
    "PILATES" to ExerciseSessionRecord.EXERCISE_TYPE_PILATES,
    "OTHER_WORKOUT" to ExerciseSessionRecord.EXERCISE_TYPE_OTHER_WORKOUT,
  )

  suspend fun write(context: Context, workout: JSONObject): Result {
    if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) return Result(false, null)
    val client = HealthConnectClient.getOrCreate(context)
    val granted = client.permissionController.getGrantedPermissions()
    fun can(permission: String) = permission in granted
    if (!can(HealthPermission.getWritePermission(ExerciseSessionRecord::class))) return Result(false, null)

    val typeKey = workout.getString("typeKey")
    val sessionId = workout.getString("sessionId")
    val start = Instant.ofEpochMilli(workout.getLong("startedAt"))
    val end = Instant.ofEpochMilli(maxOf(workout.getLong("endedAt"), workout.getLong("startedAt") + 1000))
    val rules = ZoneId.systemDefault().rules
    val startOffset = rules.getOffset(start)
    val endOffset = rules.getOffset(end)
    val tag = "$TAG_PREFIX$typeKey:$sessionId"
    val device = Device(type = Device.TYPE_WATCH)
    fun metadata(suffix: String = "") = Metadata.activelyRecorded(device = device, clientRecordId = tag + suffix, clientRecordVersion = 1L)
    fun inSession(t: Instant) = !t.isBefore(start) && !t.isAfter(end)

    val routePoints = workout.optJSONArray("route") ?: JSONArray()
    val locations = (0 until routePoints.length()).mapNotNull { i ->
      val p = routePoints.getJSONArray(i)
      val time = Instant.ofEpochMilli(p.getLong(0))
      if (!inSession(time)) return@mapNotNull null
      ExerciseRoute.Location(
        time = time,
        latitude = p.getDouble(1),
        longitude = p.getDouble(2),
        altitude = if (p.isNull(3)) null else Length.meters(p.getDouble(3)),
        horizontalAccuracy = if (p.isNull(4)) null else Length.meters(p.getDouble(4)),
      )
    }.sortedBy { it.time }.distinctBy { it.time }
    val route = if (locations.size > 1 && can(HealthPermission.PERMISSION_WRITE_EXERCISE_ROUTE)) ExerciseRoute(locations) else null

    val pauseList = workout.optJSONArray("pauses") ?: JSONArray()
    val segments = (0 until pauseList.length()).mapNotNull { i ->
      val p = pauseList.getJSONArray(i)
      val from = Instant.ofEpochMilli(p.getLong(0)).coerceIn(start, end)
      val to = Instant.ofEpochMilli(p.getLong(1)).coerceIn(start, end)
      if (!to.isAfter(from)) null else ExerciseSegment(from, to, ExerciseSegment.EXERCISE_SEGMENT_TYPE_PAUSE)
    }.sortedBy { it.startTime }.fold(mutableListOf<ExerciseSegment>()) { acc, s ->
      if (acc.isEmpty() || !s.startTime.isBefore(acc.last().endTime)) acc += s
      acc
    }

    val records = mutableListOf<Record>(
      ExerciseSessionRecord(
        startTime = start,
        startZoneOffset = startOffset,
        endTime = end,
        endZoneOffset = endOffset,
        metadata = metadata(workout.optString("routeId").takeIf { UUID_PATTERN.matches(it) }?.let { ":route:$it" } ?: ""),
        exerciseType = EXERCISE_TYPES[workout.optString("healthConnect")] ?: ExerciseSessionRecord.EXERCISE_TYPE_OTHER_WORKOUT,
        segments = segments,
        exerciseRoute = route,
      ),
    )

    if (can(HealthPermission.getWritePermission(HeartRateRecord::class))) {
      val beats = workout.optJSONArray("heartRate") ?: JSONArray()
      val samples = (0 until beats.length()).mapNotNull { i ->
        val b = beats.getJSONArray(i)
        val time = Instant.ofEpochMilli(b.getLong(0))
        val bpm = Math.round(b.getDouble(1))
        if (inSession(time) && bpm in 1..300) HeartRateRecord.Sample(time, bpm) else null
      }.sortedBy { it.time }
      // One record per chunk keeps each write well inside Health Connect's size limits.
      samples.chunked(1000).forEachIndexed { index, chunk ->
        val chunkEnd = chunk.last().time.let { if (it.isAfter(chunk.first().time)) it else it.plusSeconds(1) }
        records += HeartRateRecord(
          startTime = chunk.first().time,
          startZoneOffset = rules.getOffset(chunk.first().time),
          endTime = chunkEnd,
          endZoneOffset = rules.getOffset(chunkEnd),
          samples = chunk,
          metadata = metadata(":hr:$index"),
        )
      }
    }

    val distanceM = workout.optDouble("distanceM", 0.0)
    if (distanceM > 0 && can(HealthPermission.getWritePermission(DistanceRecord::class))) {
      records += DistanceRecord(start, startOffset, end, endOffset, Length.meters(distanceM), metadata(":distance"))
    }
    val kcal = workout.optDouble("energyKcal", 0.0)
    if (kcal > 0 && can(HealthPermission.getWritePermission(ActiveCaloriesBurnedRecord::class))) {
      records += ActiveCaloriesBurnedRecord(start, startOffset, end, endOffset, Energy.kilocalories(kcal), metadata(":energy"))
    }

    return try {
      val ids = client.insertRecords(records).recordIdsList
      Result(true, ids.firstOrNull())
    } catch (e: Exception) {
      Log.w(TAG, "Health Connect write failed", e)
      Result(false, null)
    }
  }
}
