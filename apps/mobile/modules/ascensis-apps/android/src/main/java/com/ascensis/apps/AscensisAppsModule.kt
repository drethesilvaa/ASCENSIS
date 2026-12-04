package com.ascensis.apps

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AscensisAppsModule : Module() {
  private fun launchIntent(packageName: String): Intent? =
    appContext.reactContext?.packageManager?.getLaunchIntentForPackage(packageName)

  override fun definition() = ModuleDefinition {
    Name("AscensisApps")

    Function("installed") { packageNames: List<String> ->
      packageNames.filter { launchIntent(it) != null }
    }

    Function("open") { packageName: String ->
      val intent = launchIntent(packageName)
      val context = appContext.reactContext
      if (intent == null || context == null) {
        false
      } else {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { context.startActivity(intent) }.isSuccess
      }
    }
  }
}
