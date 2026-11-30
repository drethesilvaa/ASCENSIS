package com.ascensis.watch

import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/** Same JavaScript surface as ios/AscensisWatchModule.swift, backed by Ascensis on Wear OS. */
class AscensisWatchModule : Module() {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AscensisWatch")

    Events("onWatchEvent")

    OnCreate {
      WearSessionCenter.init(context)
    }

    OnDestroy {
      scope.cancel()
    }

    OnStartObserving("onWatchEvent") {
      WearSessionCenter.emit = { event, body -> sendEvent("onWatchEvent", body + ("event" to event)) }
    }

    OnStopObserving("onWatchEvent") {
      WearSessionCenter.emit = null
    }

    Function("availability") {
      WearSessionCenter.init(context)
      WearSessionCenter.availability()
    }

    /** The live session, if the watch is recording one right now (for a JS start after a cold launch). */
    Function("current") {
      WearSessionCenter.latest
    }

    AsyncFunction("start") { typeKey: String, outdoor: Boolean, routeId: String?, promise: Promise ->
      WearSessionCenter.init(context)
      scope.launch {
        try {
          WearSessionCenter.start(typeKey, outdoor, routeId)
          promise.resolve(null)
        } catch (e: Exception) {
          promise.reject("ERR_WATCH_START", e.message ?: "The watch could not start the workout.", e)
        }
      }
    }

    Function("pause") { WearSessionCenter.control("pause") }
    Function("resume") { WearSessionCenter.control("resume") }
    Function("end") { WearSessionCenter.control("end") }
    Function("setMaxHeartRate") { bpm: Int -> WearSessionCenter.setMaxHeartRate(bpm) }
    Function("syncRecentSports") { keys: List<String> ->
      WearSessionCenter.init(context)
      WearSessionCenter.syncRecentSports(keys)
    }
    Function("syncRoutes") { json: String ->
      WearSessionCenter.init(context)
      WearSessionCenter.syncRoutes(json)
    }
  }
}
