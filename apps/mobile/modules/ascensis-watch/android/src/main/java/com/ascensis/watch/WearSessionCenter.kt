package com.ascensis.watch

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.concurrent.futures.await
import androidx.wear.remote.interactions.RemoteActivityHelper
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.wearable.Asset
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.Node
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/**
 * The phone end of a workout recorded on Wear OS: the Android counterpart of
 * ios/WatchSessionCenter.swift, with the same events for JavaScript.
 *
 * The watch owns the workout (Health Services) and streams it here over the
 * Wearable Data Layer. Messages reach [WatchListenerService] even while the app
 * is closed, so a workout started on the watch is followed, and saved to
 * Health Connect when it ends, whether or not JavaScript is running.
 */
internal object WearSessionCenter {
  private const val TAG = "AscensisWatch"

  /** Set by the Expo module while JavaScript is listening. */
  @Volatile
  var emit: ((String, Map<String, Any?>) -> Unit)? = null

  /** The latest live state, so JavaScript that starts late (cold launch) can catch up. */
  @Volatile
  var latest: Map<String, Any?>? = null
    private set

  @Volatile
  private var availability: Map<String, Any?> = mapOf("supported" to false, "paired" to false, "installed" to false)

  private lateinit var app: Context
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private val main = Handler(Looper.getMainLooper())
  private val writing = Mutex()
  private val remoteExecutor = Executors.newSingleThreadExecutor()

  @Synchronized
  fun init(context: Context) {
    if (::app.isInitialized) return
    app = context.applicationContext
    try {
      Wearable.getCapabilityClient(app).addListener({ refresh() }, WearProtocol.CAPABILITY)
    } catch (e: Exception) {
      Log.d(TAG, "capability listener: ${e.message}")
    }
    refresh()
    // A workout may already be running on the watch (this app was closed or restarted).
    send(WearProtocol.PING, ByteArray(0))
  }

  // region availability

  fun availability(): Map<String, Any?> {
    refresh()
    return availability
  }

  private fun refresh() {
    scope.launch {
      val next = try {
        val supported = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(app) == ConnectionResult.SUCCESS
        if (!supported) {
          mapOf("supported" to false, "paired" to false, "installed" to false)
        } else {
          val connected = Wearable.getNodeClient(app).connectedNodes.await()
          val installed = Wearable.getCapabilityClient(app).getCapability(WearProtocol.CAPABILITY, CapabilityClient.FILTER_ALL).await().nodes
          mapOf("supported" to true, "paired" to (connected.isNotEmpty() || installed.isNotEmpty()), "installed" to installed.isNotEmpty())
        }
      } catch (e: Exception) {
        // No Wear OS companion on this phone: the Wearable API is not connected.
        mapOf("supported" to false, "paired" to false, "installed" to false)
      }
      if (next != availability) {
        availability = next
        publish("availability", next)
      }
      retryPending()
    }
  }

  // endregion

  // region starting and controls

  private suspend fun watchNode(): Node? {
    val nodes = Wearable.getCapabilityClient(app).getCapability(WearProtocol.CAPABILITY, CapabilityClient.FILTER_REACHABLE).await().nodes
    return nodes.firstOrNull { it.isNearby } ?: nodes.firstOrNull()
  }

  /**
   * Opens Ascensis on the watch, which then starts the workout and streams it here.
   * `routeId`: a saved route (sent earlier with [syncRoutes]) for the watch to guide along; always outdoors.
   */
  suspend fun start(typeKey: String, outdoor: Boolean, routeId: String?) {
    val node = watchNode() ?: throw IllegalStateException("Your watch is not connected, or Ascensis is not installed on it.")
    val uri = Uri.Builder().scheme(WearProtocol.START_SCHEME).authority("start")
      .appendQueryParameter("type", typeKey)
      .appendQueryParameter("outdoor", if (outdoor || routeId != null) "1" else "0")
      .apply { if (!routeId.isNullOrEmpty()) appendQueryParameter("route", routeId) }
      .build()
    val intent = Intent(Intent.ACTION_VIEW).addCategory(Intent.CATEGORY_BROWSABLE).setData(uri)
    RemoteActivityHelper(app, remoteExecutor).startRemoteActivity(intent, node.id).await()
    retryPending()
  }

  fun control(command: String) = send(WearProtocol.CONTROL, command.toByteArray())

  /** Wear OS has no date of birth to read, so the phone passes the max heart rate from the athlete's profile. */
  fun setMaxHeartRate(bpm: Int) = send(WearProtocol.PROFILE, JSONObject().put("maxHeartRate", bpm).toString().toByteArray())

  /**
   * The athlete's saved routes for the watch, as one JSON document (`{"version":1,"routes":[…]}`).
   * A data item rather than a message: the Data Layer keeps the newest one and delivers it
   * whenever the watch is next connected, and the watch reads it again on launch.
   */
  fun syncRoutes(json: String) {
    scope.launch {
      try {
        val request = PutDataMapRequest.create(WearProtocol.ROUTES).apply {
          dataMap.putAsset("routes", Asset.createFromBytes(json.toByteArray()))
          // Identical lists leave the item unchanged, so the watch is not woken for nothing.
          dataMap.putInt("hash", json.hashCode())
        }.asPutDataRequest()
        Wearable.getDataClient(app).putDataItem(request).await()
      } catch (e: Exception) {
        Log.d(TAG, "syncRoutes: ${e.message}")
      }
    }
  }

  /** The athlete's recent sports, newest first; the watch orders its ring by them. */
  fun syncRecentSports(keys: List<String>) {
    scope.launch {
      try {
        val request = PutDataMapRequest.create(WearProtocol.RECENT).apply {
          dataMap.putStringArrayList("sports", ArrayList(keys))
        }.asPutDataRequest()
        Wearable.getDataClient(app).putDataItem(request).await()
      } catch (e: Exception) {
        Log.d(TAG, "syncRecentSports: ${e.message}")
      }
    }
  }

  private fun send(path: String, data: ByteArray) {
    scope.launch {
      try {
        val node = watchNode() ?: return@launch
        Wearable.getMessageClient(app).sendMessage(node.id, path, data).await()
      } catch (e: Exception) {
        Log.d(TAG, "send $path: ${e.message}")
      }
    }
  }

  // endregion

  // region from the watch

  fun onMessage(path: String, data: ByteArray) {
    val body = try {
      JSONObject(String(data)).toMap()
    } catch (e: Exception) {
      return
    }
    when (path) {
      WearProtocol.METRICS -> publish("metrics", body)
      WearProtocol.STATE -> publish("state", body)
      WearProtocol.ERROR -> publish("error", body)
    }
  }

  /** A finished workout: save it to Health Connect, then tell JavaScript. */
  suspend fun onWorkout(workout: JSONObject) {
    val result = writing.withLock { HealthConnectWriter.write(app, workout) }
    if (!result.saved) savePending(workout)
    publish(
      "ended",
      mapOf(
        "typeKey" to workout.optString("typeKey"),
        "workoutId" to result.recordId,
        "saved" to result.saved,
        "startedAt" to workout.optLong("startedAt"),
        "durationSec" to workout.optDouble("durationSec", 0.0),
        "distanceM" to workout.optDouble("distanceM", 0.0),
        "averageHeartRate" to (if (workout.isNull("averageHeartRate")) null else workout.optDouble("averageHeartRate")),
        "energyKcal" to workout.optDouble("energyKcal", 0.0),
      ),
    )
  }

  private fun publish(event: String, body: Map<String, Any?>) {
    when (event) {
      "ended" -> latest = null
      "availability" -> Unit
      else -> latest = body + ("event" to event)
    }
    main.post { emit?.invoke(event, body) }
  }

  // endregion

  // region workouts Health Connect did not take yet (no permission, not installed)

  private val pendingDir get() = File(app.filesDir, "ascensis-watch-pending")

  private fun savePending(workout: JSONObject) {
    try {
      pendingDir.mkdirs()
      File(pendingDir, "${workout.getString("sessionId")}.json").writeText(workout.toString())
    } catch (e: Exception) {
      Log.w(TAG, "could not keep workout for later", e)
    }
  }

  /** Written quietly: the next Health Connect sync imports them. */
  private suspend fun retryPending() {
    val files = pendingDir.listFiles { f -> f.extension == "json" } ?: return
    for (file in files) {
      val workout = try {
        JSONObject(file.readText())
      } catch (e: Exception) {
        file.delete()
        continue
      }
      if (writing.withLock { HealthConnectWriter.write(app, workout) }.saved) file.delete()
    }
  }

  // endregion
}
