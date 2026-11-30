package com.ascensis.wear

import android.content.Context
import android.net.Uri
import android.util.Log
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.tasks.await

/**
 * The athlete's recent sports, newest first, so the ring opens on what they actually do.
 *
 * The phone sends the list from the athlete's log (anything recorded, imported or
 * logged) and a sport started here moves to the front at once, so it works without
 * the phone too. Kept in the app's preferences.
 */
object RecentSports {
  private const val PREFS = "ascensis"
  private const val KEY = "recentSports"

  private val state = MutableStateFlow<List<String>>(emptyList())
  val keys: StateFlow<List<String>> = state
  private var loaded = false

  fun load(context: Context) {
    if (loaded) return
    loaded = true
    val saved = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
    if (!saved.isNullOrEmpty()) state.value = saved.split(',')
  }

  /** The phone's list replaces ours: it already includes what was recorded here. */
  fun received(context: Context, keys: List<String>) = save(context, keys.distinct())

  /** A sport started on the watch goes to the front. */
  fun used(context: Context, typeKey: String) {
    load(context)
    save(context, listOf(typeKey) + state.value.filter { it != typeKey })
  }

  /** Reads the phone's current item, in case it changed while this app was not listening. */
  suspend fun refresh(context: Context) {
    load(context)
    try {
      val items = Wearable.getDataClient(context).getDataItems(Uri.parse("wear://*${Paths.RECENT}")).await()
      try {
        for (item in items) DataMapItem.fromDataItem(item).dataMap.getStringArrayList("sports")?.let { received(context, it) }
      } finally {
        items.release()
      }
    } catch (e: Exception) {
      Log.d("AscensisWear", "recent refresh: ${e.message}")
    }
  }

  private fun save(context: Context, keys: List<String>) {
    val list = keys.take(MAX)
    if (list == state.value) return
    state.value = list
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, list.joinToString(",")).apply()
  }

  private const val MAX = 12

  /** Recent sports first, newest first, then the rest in their usual order. */
  fun ordered(all: List<WearSport>, recent: List<String>): List<WearSport> {
    val first = recent.mapNotNull { key -> all.firstOrNull { it.typeKey == key } }
    return first + all.filter { it !in first }
  }
}
