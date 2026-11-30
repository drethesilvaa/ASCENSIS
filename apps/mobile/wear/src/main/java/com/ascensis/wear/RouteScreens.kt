package com.ascensis.wear

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.NorthEast
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.booleanResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.material.Icon
import androidx.wear.compose.material.Text
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.model.CameraPosition
import com.google.android.gms.maps.model.JointType
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.LatLngBounds
import com.google.android.gms.maps.model.MapStyleOptions
import com.google.android.gms.maps.model.RoundCap
import com.google.maps.android.compose.Circle
import com.google.maps.android.compose.GoogleMap
import com.google.maps.android.compose.MapProperties
import com.google.maps.android.compose.MapUiSettings
import com.google.maps.android.compose.Polyline
import com.google.maps.android.compose.rememberCameraPositionState
import kotlin.math.cos
import kotlin.math.min

// region choosing a route

/**
 * The athlete's saved routes for this sport, one card each: name, distance and climb,
 * outline, best time. Tapping one starts the workout with it loaded.
 */
@Composable
internal fun RouteListScreen(routes: List<SavedRoute>, onBack: () -> Unit, onPick: (SavedRoute) -> Unit) {
  BackHandler { onBack() }
  ScalingLazyColumn(
    modifier = Modifier.fillMaxSize().background(Palette.bg),
    autoCentering = null,
    contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 28.dp, bottom = 36.dp),
    verticalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    item { TrackedLabel(stringResource(R.string.routes), color = Palette.gold) }
    items(routes.size) { i -> RouteCard(routes[i]) { onPick(routes[i]) } }
  }
}

@Composable
private fun RouteCard(route: SavedRoute, onClick: () -> Unit) {
  Column(
    modifier = Modifier
      .fillMaxWidth()
      .clip(RoundedCornerShape(14.dp))
      .background(Palette.surface)
      .border(1.dp, Palette.line, RoundedCornerShape(14.dp))
      .clickable(onClick = onClick)
      .padding(10.dp),
    verticalArrangement = Arrangement.spacedBy(5.dp),
  ) {
    Row(verticalAlignment = Alignment.Top) {
      Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(route.name, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Palette.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
          val (d, unit) = Format.distance(route.distanceM)
          Text("$d $unit", style = Type.figure(13.sp).copy(color = Palette.textMuted))
          route.elevationGainM?.takeIf { it > 0 }?.let { climb ->
            Text("·", fontSize = 13.sp, color = Palette.textFaint)
            Icon(Icons.Rounded.NorthEast, contentDescription = null, tint = Palette.textMuted, modifier = Modifier.size(10.dp))
            Text(Format.climb(climb), style = Type.figure(13.sp).copy(color = Palette.textMuted))
          }
        }
      }
      RouteCanvas(planned = route.points, done = emptyList(), plannedColor = Palette.lume, showPosition = false, modifier = Modifier.size(40.dp))
    }
    Hairline()
    Row(verticalAlignment = Alignment.CenterVertically) {
      val best = route.bestSec
      if (best != null) {
        Icon(Icons.Rounded.EmojiEvents, contentDescription = null, tint = Palette.gold, modifier = Modifier.size(12.dp))
        Text(Format.clock(best), style = Type.figure(14.sp).copy(color = Palette.gold), modifier = Modifier.padding(start = 3.dp))
      } else {
        Text(stringResource(R.string.no_best_yet), fontSize = 12.sp, color = Palette.textFaint)
      }
      Spacer(Modifier.weight(1f))
      TrackedLabel(stringResource(R.string.start_route), color = Palette.gold)
    }
  }
}

// endregion

// region following a route

/** Distance still to go, a progress rule, and a clear warning when off the route. */
@Composable
internal fun RouteProgressBlock(ui: WorkoutUi) {
  val share = if (ui.routeTotalM > 0) min(1.0, ui.routeAlongM / ui.routeTotalM).toFloat() else 0f
  val tint = if (ui.offRoute) Palette.danger else Palette.gold
  Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(5.dp)) {
    if (ui.routeCompleted) {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Icon(Icons.Rounded.Flag, contentDescription = null, tint = Palette.gold, modifier = Modifier.size(16.dp))
        Text(stringResource(R.string.route_complete), fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = Palette.gold)
      }
    } else {
      val (value, unit) = Format.distance(ui.routeRemainingM ?: 0.0)
      Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
        Text(value, style = Type.number(46.sp).copy(color = if (ui.offRoute) Palette.danger else Palette.text), maxLines = 1, modifier = Modifier.alignByBaseline())
        Text(unit, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = Palette.textMuted, modifier = Modifier.alignByBaseline().padding(start = 3.dp))
      }
    }
    Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(50)).background(Palette.lineStrong)) {
      Box(Modifier.fillMaxWidth(share.coerceAtLeast(0.02f)).height(4.dp).clip(RoundedCornerShape(50)).background(tint))
    }
    if (ui.offRoute) {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Icon(Icons.Rounded.Warning, contentDescription = null, tint = Palette.danger, modifier = Modifier.size(11.dp))
        TrackedLabel(stringResource(R.string.off_route), color = Palette.danger)
      }
    } else {
      ui.plannedRoute?.name?.let { Text(it, fontSize = 12.sp, color = Palette.textFaint, maxLines = 1, overflow = TextOverflow.Ellipsis) }
    }
  }
}

// endregion

// region the live map

/**
 * The live map: the planned route in lavender, the ground covered in gold, and where
 * the athlete is. Tiles come from Google Maps (through the phone, or the watch's own
 * connection); a build without a Maps key, or a watch with no connection, still shows
 * the lines. A band on top keeps the time and the distance (or what is left) in view.
 * Map gestures are off so a swipe turns the page, as everywhere else in the workout.
 */
@Composable
internal fun LiveMapScreen(ui: WorkoutUi, elapsedSec: Double) {
  val planned = remember(ui.plannedRoute) { ui.plannedRoute?.points.orEmpty() }
  Box(Modifier.fillMaxSize().background(Palette.bg)) {
    if (booleanResource(R.bool.has_maps_key)) {
      GoogleLiveMap(planned, ui.route)
    } else {
      RouteCanvas(planned = planned, done = ui.route, plannedColor = Palette.lume.copy(alpha = 0.85f), showPosition = true, modifier = Modifier.fillMaxSize().padding(horizontal = 34.dp, vertical = 52.dp))
      if (planned.isEmpty() && ui.route.size < 2) {
        Text(stringResource(R.string.waiting_gps), fontSize = 12.sp, color = Palette.textFaint, modifier = Modifier.align(Alignment.Center))
      }
    }

    Row(
      modifier = Modifier
        .align(Alignment.TopCenter)
        .padding(top = 24.dp)
        .clip(RoundedCornerShape(50))
        .background(Palette.bg.copy(alpha = 0.82f))
        .padding(horizontal = 12.dp, vertical = 5.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
      Text(Format.clock(elapsedSec), style = Type.figure(16.sp))
      val remaining = ui.routeRemainingM
      if (remaining != null && !ui.routeCompleted) {
        val (d, unit) = Format.distance(remaining)
        Text("$d $unit", style = Type.figure(16.sp).copy(color = if (ui.offRoute) Palette.danger else Palette.lume))
        Text(stringResource(R.string.to_go_short), fontSize = 11.sp, color = Palette.textMuted)
      } else {
        val (d, unit) = Format.distance(ui.distanceM)
        Text("$d $unit", style = Type.figure(16.sp).copy(color = Palette.gold))
      }
    }

    if (ui.offRoute) {
      Row(
        modifier = Modifier
          .align(Alignment.BottomCenter)
          .padding(bottom = 26.dp)
          .clip(RoundedCornerShape(50))
          .background(Palette.danger)
          .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
      ) {
        Icon(Icons.Rounded.Warning, contentDescription = null, tint = Palette.bg, modifier = Modifier.size(13.dp))
        Text(stringResource(R.string.off_route), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Palette.bg)
      }
    }
  }
}

@Composable
private fun GoogleLiveMap(planned: List<Pair<Double, Double>>, done: List<Pair<Double, Double>>) {
  val here = done.lastOrNull()?.let { LatLng(it.first, it.second) }
  val start = planned.firstOrNull()?.let { LatLng(it.first, it.second) }
  val camera = rememberCameraPositionState { position = CameraPosition.fromLatLngZoom(here ?: start ?: LatLng(0.0, 0.0), if (here ?: start != null) 16f else 1f) }
  // Follow the athlete; before the first fix, frame the planned route.
  LaunchedEffect(here) {
    when {
      here != null -> camera.animate(CameraUpdateFactory.newLatLngZoom(here, camera.position.zoom.coerceAtLeast(15f)), 700)
      planned.size > 1 -> runCatching {
        val bounds = LatLngBounds.builder().apply { planned.forEach { include(LatLng(it.first, it.second)) } }.build()
        camera.move(CameraUpdateFactory.newLatLngBounds(bounds, 60))
      }
    }
  }
  GoogleMap(
    modifier = Modifier.fillMaxSize(),
    cameraPositionState = camera,
    properties = remember { MapProperties(mapStyleOptions = MapStyleOptions(DARK_MAP_STYLE), isBuildingEnabled = false, isIndoorEnabled = false) },
    uiSettings = remember {
      MapUiSettings(
        compassEnabled = false, indoorLevelPickerEnabled = false, mapToolbarEnabled = false, myLocationButtonEnabled = false,
        rotationGesturesEnabled = false, scrollGesturesEnabled = false, tiltGesturesEnabled = false, zoomControlsEnabled = false, zoomGesturesEnabled = false,
      )
    },
  ) {
    if (planned.size > 1) {
      Polyline(points = planned.map { LatLng(it.first, it.second) }, color = Palette.lume.copy(alpha = 0.85f), width = 14f, jointType = JointType.ROUND, startCap = RoundCap(), endCap = RoundCap())
    }
    if (done.size > 1) {
      Polyline(points = done.map { LatLng(it.first, it.second) }, color = Palette.gold, width = 11f, jointType = JointType.ROUND, startCap = RoundCap(), endCap = RoundCap())
    }
    start?.let { Circle(center = it, radius = 5.0, fillColor = Palette.bg, strokeColor = Palette.lume, strokeWidth = 5f) }
    here?.let {
      Circle(center = it, radius = 14.0, fillColor = Palette.lume.copy(alpha = 0.3f), strokeWidth = 0f)
      Circle(center = it, radius = 6.0, fillColor = Palette.lume, strokeColor = Palette.bg, strokeWidth = 3f)
    }
  }
}

/** Muted night style in the Ascensis palette: no points of interest, quiet labels. */
private const val DARK_MAP_STYLE = """[
  {"elementType":"geometry","stylers":[{"color":"#15141d"}]},
  {"elementType":"labels.text.fill","stylers":[{"color":"#8a8398"}]},
  {"elementType":"labels.text.stroke","stylers":[{"color":"#0b0d14"}]},
  {"elementType":"labels.icon","stylers":[{"visibility":"off"}]},
  {"featureType":"poi","stylers":[{"visibility":"off"}]},
  {"featureType":"transit","stylers":[{"visibility":"off"}]},
  {"featureType":"road","elementType":"geometry","stylers":[{"color":"#2a2735"}]},
  {"featureType":"road","elementType":"labels","stylers":[{"visibility":"simplified"}]},
  {"featureType":"water","elementType":"geometry","stylers":[{"color":"#0b0d14"}]},
  {"featureType":"landscape.natural","elementType":"geometry","stylers":[{"color":"#1a1922"}]},
  {"featureType":"administrative","elementType":"geometry","stylers":[{"visibility":"off"}]}
]"""

// endregion

/**
 * A planned route and the ground covered, fitted together into the box (longitude scaled
 * by latitude), with a lavender dot where the athlete is. Used for the route cards and
 * for the map page when there are no map tiles.
 */
@Composable
internal fun RouteCanvas(
  planned: List<Pair<Double, Double>>,
  done: List<Pair<Double, Double>>,
  plannedColor: Color,
  showPosition: Boolean,
  modifier: Modifier = Modifier,
) {
  if (planned.size < 2 && done.size < 2) {
    Box(modifier)
    return
  }
  Canvas(modifier) {
    val all = planned + done
    val lat0 = Math.toRadians(all[0].first)
    fun x(p: Pair<Double, Double>) = p.second * cos(lat0)
    val minX = all.minOf { x(it) }
    val maxX = all.maxOf { x(it) }
    val minY = all.minOf { it.first }
    val maxY = all.maxOf { it.first }
    val span = maxOf(maxX - minX, maxY - minY, 0.0002)
    val scale = min(size.width, size.height) / span * 0.92
    val offsetX = (size.width - (maxX - minX) * scale) / 2
    val offsetY = (size.height - (maxY - minY) * scale) / 2
    fun at(p: Pair<Double, Double>) = Offset((offsetX + (x(p) - minX) * scale).toFloat(), (offsetY + (maxY - p.first) * scale).toFloat())
    fun line(points: List<Pair<Double, Double>>, color: Color, width: Float) {
      if (points.size < 2) return
      val path = Path().apply {
        at(points[0]).let { moveTo(it.x, it.y) }
        for (p in points.drop(1)) at(p).let { lineTo(it.x, it.y) }
      }
      drawPath(path, color, style = Stroke(width = width, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
    line(planned, plannedColor, (if (done.isEmpty()) 2f else 4f).dp.toPx())
    line(done, Palette.gold, 2.5.dp.toPx())
    if (showPosition) {
      done.lastOrNull()?.let {
        val c = at(it)
        drawCircle(Palette.lume.copy(alpha = 0.3f), radius = 8.dp.toPx(), center = c)
        drawCircle(Palette.lume, radius = 4.dp.toPx(), center = c)
      }
    }
  }
}

