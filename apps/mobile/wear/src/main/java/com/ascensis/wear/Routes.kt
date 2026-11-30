package com.ascensis.wear

import android.content.Context
import android.net.Uri
import android.util.Log
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.io.File
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** A route the athlete saved in the Ascensis phone app, as the phone sends it. Same fields as the Apple Watch app's. */
data class SavedRoute(
  val id: String,
  val name: String,
  val typeKey: String,
  /** Google encoded polyline. */
  val polyline: String,
  val distanceM: Double,
  val elevationGainM: Double?,
  val bestSec: Double?,
  val attempts: Int,
) {
  val points: List<Pair<Double, Double>> by lazy { decodePolyline(polyline) }
}

/** On-foot sports share routes (a hike can be run); others keep to their own. Same rule as the phone and the Apple Watch. */
private val footSports = setOf("running", "walking", "hiking", "wheelchair_racing")
fun sameRouteFamily(a: String, b: String) = a == b || (a in footSports && b in footSports)

/**
 * The saved routes on this watch. The phone puts the whole list in a Data Layer item
 * (`/ascensis/routes`) whenever it changes; the newest replaces the old one and is kept
 * in a file, so the routes are there without the phone.
 */
object RouteStore {
  private const val TAG = "AscensisWear"
  private const val FILE = "ascensis-routes.json"

  private val state = MutableStateFlow<List<SavedRoute>>(emptyList())
  val routes: StateFlow<List<SavedRoute>> = state
  private var loaded = false

  fun routesFor(sport: WearSport): List<SavedRoute> = if (sport.tracksDistance) state.value.filter { sameRouteFamily(it.typeKey, sport.typeKey) } else emptyList()

  fun route(id: String?): SavedRoute? = id?.let { wanted -> state.value.firstOrNull { it.id == wanted } }

  /** The stored copy, once per process. */
  fun load(context: Context) {
    if (loaded) return
    loaded = true
    runCatching { File(context.filesDir, FILE).readText() }.getOrNull()?.let { parse(it) }?.let { state.value = it }
  }

  /** Reads the phone's current item, in case it changed while this app was not listening. */
  suspend fun refresh(context: Context) {
    load(context)
    try {
      val items = Wearable.getDataClient(context).getDataItems(Uri.parse("wear://*${Paths.ROUTES}")).await()
      try {
        for (item in items) {
          val asset = DataMapItem.fromDataItem(item).dataMap.getAsset("routes") ?: continue
          received(context, Wearable.getDataClient(context).getFdForAsset(asset).await().inputStream.use { it.readBytes() })
        }
      } finally {
        items.release()
      }
    } catch (e: Exception) {
      Log.d(TAG, "routes refresh: ${e.message}")
    }
  }

  fun received(context: Context, bytes: ByteArray) {
    val text = String(bytes)
    val routes = parse(text) ?: return
    runCatching { File(context.filesDir, FILE).writeText(text) }
    state.value = routes
  }

  /** `{"version":1,"routes":[…]}`; null when it is not one. */
  internal fun parse(text: String): List<SavedRoute>? = try {
    val list = JSONObject(text).getJSONArray("routes")
    (0 until list.length()).mapNotNull { i ->
      val r = list.getJSONObject(i)
      val polyline = r.optString("polyline")
      if (polyline.isEmpty()) return@mapNotNull null
      SavedRoute(
        id = r.getString("id"),
        name = r.optString("name"),
        typeKey = r.optString("typeKey"),
        polyline = polyline,
        distanceM = r.optDouble("distanceM", 0.0),
        elevationGainM = r.optDouble("elevationGainM").takeUnless { it.isNaN() },
        bestSec = r.optDouble("bestSec").takeUnless { it.isNaN() },
        attempts = r.optInt("attempts", 0),
      )
    }
  } catch (e: Exception) {
    null
  }
}

/**
 * Where the athlete is along a saved route: how far along, how far off it.
 *
 * The route is a polyline with cumulative distances; each fix is projected onto
 * the nearest segment. The search starts near the last match so a route that
 * crosses itself (a loop, an out-and-back) does not jump ahead. Port of the
 * Apple Watch app's RouteGuide (targets/watch/Routes.swift).
 */
class RouteGuide private constructor(val points: List<Pair<Double, Double>>, private val cumulative: DoubleArray) {
  val totalM: Double get() = cumulative.last()
  private var lastIndex = 0

  data class Fix(val alongM: Double, val offM: Double)

  fun locate(lat: Double, lng: Double): Fix {
    // Near the last match first (back a little, well ahead), then everywhere if that is far off.
    var best = nearest(lat, lng, max(0, lastIndex - 10), min(points.size - 2, lastIndex + 150))
    if (best.third > 60) {
      val global = nearest(lat, lng, 0, points.size - 2)
      if (global.third < best.third - 20) best = global
    }
    lastIndex = best.first
    return Fix(best.second, best.third)
  }

  /** (segment index, metres along the route, metres off it). */
  private fun nearest(lat: Double, lng: Double, from: Int, to: Int): Triple<Int, Double, Double> {
    var result = Triple(from, 0.0, Double.MAX_VALUE)
    for (i in from..to) {
      val (t, off) = Geo.project(lat, lng, points[i], points[i + 1])
      if (off < result.third) result = Triple(i, cumulative[i] + t * (cumulative[i + 1] - cumulative[i]), off)
    }
    return result
  }

  companion object {
    fun of(route: SavedRoute): RouteGuide? = of(route.points)

    fun of(points: List<Pair<Double, Double>>): RouteGuide? {
      if (points.size < 2) return null
      val cumulative = DoubleArray(points.size)
      for (i in 1 until points.size) cumulative[i] = cumulative[i - 1] + Geo.distance(points[i - 1], points[i])
      return RouteGuide(points, cumulative)
    }
  }
}

object Geo {
  private const val EARTH_M = 6_371_008.8

  /** Great-circle distance, metres. */
  fun distance(a: Pair<Double, Double>, b: Pair<Double, Double>): Double {
    val dLat = Math.toRadians(b.first - a.first)
    val dLng = Math.toRadians(b.second - a.second)
    val h = Math.sin(dLat / 2).let { it * it } + cos(Math.toRadians(a.first)) * cos(Math.toRadians(b.first)) * Math.sin(dLng / 2).let { it * it }
    return 2 * EARTH_M * Math.asin(min(1.0, sqrt(h)))
  }

  /** Projects (lat, lng) onto segment a→b on a local flat plane: (share along the segment, distance off it in metres). */
  fun project(lat: Double, lng: Double, a: Pair<Double, Double>, b: Pair<Double, Double>): Pair<Double, Double> {
    val k = cos(Math.toRadians(a.first)) * 111_320.0
    val bx = (b.second - a.second) * k
    val by = (b.first - a.first) * 110_540
    val px = (lng - a.second) * k
    val py = (lat - a.first) * 110_540
    val len2 = bx * bx + by * by
    val t = if (len2 > 0) min(1.0, max(0.0, (px * bx + py * by) / len2)) else 0.0
    val dx = px - t * bx
    val dy = py - t * by
    return t to sqrt(dx * dx + dy * dy)
  }
}

/** Decodes a Google encoded polyline (1e-5 degrees), as the API stores routes. */
fun decodePolyline(encoded: String): List<Pair<Double, Double>> {
  val out = ArrayList<Pair<Double, Double>>()
  var index = 0
  var lat = 0
  var lng = 0
  fun next(): Int? {
    var result = 0
    var shift = 0
    while (index < encoded.length) {
      val b = encoded[index++].code - 63
      if (b < 0 || b > 63 || shift > 30) return null
      result = result or ((b and 0x1f) shl shift)
      shift += 5
      if (b < 0x20) return if (result and 1 != 0) (result shr 1).inv() else result shr 1
    }
    return null
  }
  while (index < encoded.length) {
    val dLat = next() ?: break
    val dLng = next() ?: break
    lat += dLat
    lng += dLng
    out += lat / 1e5 to lng / 1e5
  }
  return out
}
