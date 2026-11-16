package expo.modules.ascensisactivity

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.ascensis.app.MainActivity

class ActivityForegroundService : Service() {
  companion object {
    private const val CHANNEL_ID = "ascensis-live-activity"
    private const val NOTIFICATION_ID = 1808
    const val EXTRA_ACTIVITY_NAME = "activityName"
    const val EXTRA_STARTED_AT = "startedAt"
    const val EXTRA_SET_COUNT = "setCount"

    fun intent(context: Context, action: AscensisActivityModule.Action) = Intent(context, ActivityForegroundService::class.java).apply {
      this.action = action.name
    }
  }

  override fun onCreate() {
    super.onCreate()
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Live activity", NotificationManager.IMPORTANCE_LOW).apply {
        description = "Persistent timer for an active Ascensis session"
        setShowBadge(false)
        enableLights(false)
        enableVibration(false)
      })
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      AscensisActivityModule.Action.STOP.name -> {
        getSharedPreferences("ascensis_activity", MODE_PRIVATE).edit().clear().apply()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        return START_NOT_STICKY
      }
      AscensisActivityModule.Action.UPDATE.name,
      AscensisActivityModule.Action.START.name,
      null -> showNotification(intent)
    }
    return START_STICKY
  }

  private fun showNotification(intent: Intent?) {
    val saved = getSharedPreferences("ascensis_activity", MODE_PRIVATE)
    val activityName = intent?.getStringExtra(EXTRA_ACTIVITY_NAME) ?: saved.getString(EXTRA_ACTIVITY_NAME, "Activity") ?: "Activity"
    val startedAt = intent?.getLongExtra(EXTRA_STARTED_AT, saved.getLong(EXTRA_STARTED_AT, System.currentTimeMillis())) ?: saved.getLong(EXTRA_STARTED_AT, System.currentTimeMillis())
    val setCount = intent?.getIntExtra(EXTRA_SET_COUNT, saved.getInt(EXTRA_SET_COUNT, 0)) ?: saved.getInt(EXTRA_SET_COUNT, 0)
    saved.edit().putString(EXTRA_ACTIVITY_NAME, activityName).putLong(EXTRA_STARTED_AT, startedAt).putInt(EXTRA_SET_COUNT, setCount).apply()
    val openIntent = Intent(this, MainActivity::class.java).apply {
      action = Intent.ACTION_VIEW
      data = android.net.Uri.parse("ascensis://start")
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pendingIntent = PendingIntent.getActivity(this, 1808, openIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(applicationInfo.icon)
      .setColor(Color.rgb(168, 121, 69))
      .setContentTitle("${activityName.uppercase()}  •  LIVE")
      .setContentText("$setCount SETS  •  Return to session")
      .setWhen(startedAt)
      .setUsesChronometer(true)
      .setChronometerCountDown(false)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .setContentIntent(pendingIntent)
      .build()
    startForeground(NOTIFICATION_ID, notification)
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
