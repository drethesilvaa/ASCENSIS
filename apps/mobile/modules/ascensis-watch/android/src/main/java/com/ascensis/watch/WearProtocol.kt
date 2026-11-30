package com.ascensis.watch

import org.json.JSONArray
import org.json.JSONObject

/**
 * Wearable Data Layer paths shared with the watch app
 * (apps/mobile/wear/src/main/java/com/ascensis/wear/PhoneLink.kt). Change both together.
 */
internal object WearProtocol {
  /** Watch → phone messages. */
  const val METRICS = "/ascensis/metrics"
  const val STATE = "/ascensis/state"
  const val ERROR = "/ascensis/error"
  /** Watch → phone data item, one per finished workout. */
  const val WORKOUT_PREFIX = "/ascensis/workout/"
  /** Phone → watch messages. */
  const val CONTROL = "/ascensis/control"
  const val PING = "/ascensis/ping"
  /** `{"maxHeartRate": 187}`: 220 − age from the Ascensis profile, for the watch's heart-rate zones. */
  const val PROFILE = "/ascensis/profile"
  /** Phone → watch data item: the saved routes, `{"version":1,"routes":[…]}` in the asset "routes". */
  const val ROUTES = "/ascensis/routes"
  /** Phone → watch data item: the athlete's recent sports, newest first, in the string list "sports". */
  const val RECENT = "/ascensis/recent"
  /** Declared by the watch app (res/values/wear.xml). */
  const val CAPABILITY = "ascensis_watch_app"
  const val START_SCHEME = "ascensis-wear"
}

/** A flat JSON object as an event body for JavaScript. */
internal fun JSONObject.toMap(): Map<String, Any?> = keys().asSequence().associateWith { key ->
  when (val value = opt(key)) {
    JSONObject.NULL -> null
    is JSONObject -> value.toMap()
    is JSONArray -> null
    else -> value
  }
}
