package expo.modules.ascensisactivity

import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AscensisActivityModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AscensisActivity")

    Function("start") { activityName: String, startedAt: Double, setCount: Int ->
      val context = appContext.reactContext ?: return@Function
      val intent = ActivityForegroundService.intent(context, Action.START).apply {
        putExtra(ActivityForegroundService.EXTRA_ACTIVITY_NAME, activityName)
        putExtra(ActivityForegroundService.EXTRA_STARTED_AT, startedAt.toLong())
        putExtra(ActivityForegroundService.EXTRA_SET_COUNT, setCount)
      }
      ContextCompat.startForegroundService(context, intent)
    }

    Function("update") { activityName: String, startedAt: Double, setCount: Int ->
      val context = appContext.reactContext ?: return@Function
      val intent = ActivityForegroundService.intent(context, Action.UPDATE).apply {
        putExtra(ActivityForegroundService.EXTRA_ACTIVITY_NAME, activityName)
        putExtra(ActivityForegroundService.EXTRA_STARTED_AT, startedAt.toLong())
        putExtra(ActivityForegroundService.EXTRA_SET_COUNT, setCount)
      }
      context.startService(intent)
    }

    Function("stop") {
      val context = appContext.reactContext ?: return@Function
      context.startService(ActivityForegroundService.intent(context, Action.STOP))
    }
  }

  enum class Action { START, UPDATE, STOP }
}
