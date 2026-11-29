package com.ascensis.wear

import android.content.Context
import android.util.Log
import com.google.android.gms.wearable.Asset
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.tasks.await
import org.json.JSONObject

/**
 * Wearable Data Layer paths shared with the phone module
 * (modules/ascensis-watch/android/.../WearProtocol.kt). Change both together.
 */
object Paths {
  /** Watch → phone messages. */
  const val METRICS = "/ascensis/metrics"
  const val STATE = "/ascensis/state"
  const val ERROR = "/ascensis/error"
  /** Watch → phone data item, one per finished workout: `/ascensis/workout/<sessionId>`. */
  const val WORKOUT_PREFIX = "/ascensis/workout/"
  /** Phone → watch messages. */
  const val CONTROL = "/ascensis/control"
  const val PING = "/ascensis/ping"
  /** Phone → watch: `{"maxHeartRate": 187}` from the athlete's Ascensis profile. */
  const val PROFILE = "/ascensis/profile"
  /** Deep link the phone opens on the watch (RemoteActivityHelper) to start a workout. */
  const val START_SCHEME = "ascensis-wear"
}

/** Sends live updates and finished workouts to the phone. */
object PhoneLink {
  private const val TAG = "AscensisWear"

  /** Best effort: the workout keeps recording on the watch when the phone is out of reach. */
  suspend fun send(context: Context, path: String, body: JSONObject) {
    try {
      val bytes = body.toString().toByteArray()
      val messages = Wearable.getMessageClient(context)
      for (node in Wearable.getNodeClient(context).connectedNodes.await()) {
        messages.sendMessage(node.id, path, bytes).await()
      }
    } catch (e: Exception) {
      Log.d(TAG, "send $path failed: ${e.message}")
    }
  }

  /**
   * A finished workout goes out as a data item rather than a message: the Data
   * Layer keeps it until the phone is connected again, and an asset has no size
   * limit, so a long run's route and heart rate fit.
   */
  suspend fun putWorkout(context: Context, sessionId: String, workout: JSONObject): Boolean = try {
    val request = PutDataMapRequest.create(Paths.WORKOUT_PREFIX + sessionId).apply {
      dataMap.putAsset("workout", Asset.createFromBytes(workout.toString().toByteArray()))
      dataMap.putLong("at", System.currentTimeMillis())
    }.asPutDataRequest().setUrgent()
    Wearable.getDataClient(context).putDataItem(request).await()
    true
  } catch (e: Exception) {
    Log.w(TAG, "putWorkout failed", e)
    false
  }
}
