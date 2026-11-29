package com.ascensis.wear

import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import org.json.JSONObject

/** Pause, resume and end from the phone, the phone asking what is running, and the athlete's max heart rate. */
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
}
