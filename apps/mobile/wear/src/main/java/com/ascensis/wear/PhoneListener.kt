package com.ascensis.wear

import android.util.Log
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import com.google.android.gms.tasks.Tasks
import org.json.JSONObject

/**
 * Pause, resume and end from the phone, the phone asking what is running, the
 * athlete's max heart rate, and the saved routes and recent sports the phone keeps in data items.
 */
class PhoneListener : WearableListenerService() {
  override fun onMessageReceived(event: MessageEvent) {
    val service = ExerciseService.instance
    when (event.path) {
      Paths.CONTROL -> when (String(event.data)) {
        "pause" -> service?.pause()
        "resume" -> service?.resume()
        "end" -> service?.end()
      }
      Paths.PING -> if (service != null) service.ping() else ExerciseService.recover(this)
      Paths.PROFILE -> runCatching { JSONObject(String(event.data)).getDouble("maxHeartRate") }.getOrNull()?.let { ExerciseService.setMaxHeartRate(this, it) }
    }
  }

  /** Runs on a background thread, so the asset can be read here (blocking is allowed). */
  override fun onDataChanged(events: DataEventBuffer) {
    for (event in events) {
      if (event.type == DataEvent.TYPE_CHANGED && event.dataItem.uri.path == Paths.RECENT) {
        DataMapItem.fromDataItem(event.dataItem).dataMap.getStringArrayList("sports")?.let { RecentSports.received(this, it) }
        continue
      }
      if (event.type != DataEvent.TYPE_CHANGED || event.dataItem.uri.path != Paths.ROUTES) continue
      try {
        val asset = DataMapItem.fromDataItem(event.dataItem).dataMap.getAsset("routes") ?: continue
        val bytes = Tasks.await(Wearable.getDataClient(this).getFdForAsset(asset)).inputStream.use { it.readBytes() }
        RouteStore.received(this, bytes)
      } catch (e: Exception) {
        Log.d("AscensisWear", "routes: ${e.message}")
      }
    }
  }
}
