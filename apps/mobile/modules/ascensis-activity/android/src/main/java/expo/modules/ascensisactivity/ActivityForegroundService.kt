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
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.Manifest
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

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

    /** Android 14+ refuses a health foreground service unless activity recognition is granted. */
    fun canRun(context: Context): Boolean =
      Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
  }

  override fun onCreate() {
    super.onCreate()
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, getString(R.string.ascensis_activity_channel_name), NotificationManager.IMPORTANCE_LOW).apply {
        description = getString(R.string.ascensis_activity_channel_description)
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
    val activityName = intent?.getStringExtra(EXTRA_ACTIVITY_NAME) ?: saved.getString(EXTRA_ACTIVITY_NAME, getString(R.string.ascensis_activity_default_name)) ?: getString(R.string.ascensis_activity_default_name)
    val startedAt = intent?.getLongExtra(EXTRA_STARTED_AT, saved.getLong(EXTRA_STARTED_AT, System.currentTimeMillis())) ?: saved.getLong(EXTRA_STARTED_AT, System.currentTimeMillis())
    val setCount = intent?.getIntExtra(EXTRA_SET_COUNT, saved.getInt(EXTRA_SET_COUNT, 0)) ?: saved.getInt(EXTRA_SET_COUNT, 0)
    saved.edit().putString(EXTRA_ACTIVITY_NAME, activityName).putLong(EXTRA_STARTED_AT, startedAt).putInt(EXTRA_SET_COUNT, setCount).apply()
    // Brings the app back to the front, where the running session is shown.
    val openIntent = (packageManager.getLaunchIntentForPackage(packageName) ?: Intent()).apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pendingIntent = PendingIntent.getActivity(this, 1808, openIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.drawable.ascensis_notification)
      .setColor(Color.rgb(168, 121, 69))
      .setContentTitle(getString(R.string.ascensis_activity_title, activityName.uppercase()))
      .setContentText(getString(R.string.ascensis_activity_text, setCount))
      .setWhen(startedAt)
      .setUsesChronometer(true)
      .setChronometerCountDown(false)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .setContentIntent(pendingIntent)
      .build()
    try {
      val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH else 0
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type)
    } catch (e: Exception) {
      // Permission withdrawn or start not allowed: the session keeps running in the app without the notification.
      stopSelf()
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
