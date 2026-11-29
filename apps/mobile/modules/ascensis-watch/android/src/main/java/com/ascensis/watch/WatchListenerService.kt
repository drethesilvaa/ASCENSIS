package com.ascensis.watch

import android.util.Log
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

/** Receives the watch's live messages and finished workouts, including while the app is closed. */
class WatchListenerService : WearableListenerService() {
  override fun onMessageReceived(event: MessageEvent) {
    WearSessionCenter.init(this)
    WearSessionCenter.onMessage(event.path, event.data)
  }

  // Called on a background thread; the buffer is released when this returns, so items are frozen first.
  override fun onDataChanged(events: DataEventBuffer) {
    WearSessionCenter.init(this)
    val items = events
      .filter { it.type == DataEvent.TYPE_CHANGED && it.dataItem.uri.path?.startsWith(WearProtocol.WORKOUT_PREFIX) == true }
      .map { it.dataItem.freeze() }
    if (items.isEmpty()) return
    val client = Wearable.getDataClient(this)
    runBlocking {
      for (item in items) {
        try {
          withTimeout(60_000) {
            val asset = DataMapItem.fromDataItem(item).dataMap.getAsset("workout") ?: return@withTimeout
            val bytes = client.getFdForAsset(asset).await().inputStream.use { it.readBytes() }
            WearSessionCenter.onWorkout(JSONObject(String(bytes)))
          }
          // Handled (saved, or kept on this phone to retry): the watch need not send it again.
          client.deleteDataItems(item.uri).await()
        } catch (e: Exception) {
          Log.w("AscensisWatch", "could not read workout ${item.uri}", e)
        }
      }
    }
  }
}
