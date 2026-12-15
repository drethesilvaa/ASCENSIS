package com.ascensis.wear

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.util.lerp
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.DirectionsBike
import androidx.compose.material.icons.automirrored.rounded.DirectionsRun
import androidx.compose.material.icons.automirrored.rounded.DirectionsWalk
import androidx.compose.material.icons.rounded.AccessibilityNew
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Route
import androidx.compose.material.icons.rounded.FiberManualRecord
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Landscape
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Rowing
import androidx.compose.material.icons.rounded.SelfImprovement
import androidx.compose.material.icons.rounded.Sports
import androidx.compose.material.icons.rounded.SportsBasketball
import androidx.compose.material.icons.rounded.SportsCricket
import androidx.compose.material.icons.rounded.SportsGymnastics
import androidx.compose.material.icons.rounded.SportsHandball
import androidx.compose.material.icons.rounded.SportsMartialArts
import androidx.compose.material.icons.rounded.SportsMma
import androidx.compose.material.icons.rounded.SportsRugby
import androidx.compose.material.icons.rounded.SportsSoccer
import androidx.compose.material.icons.rounded.SportsTennis
import androidx.compose.material.icons.rounded.SportsVolleyball
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.pager.VerticalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.material.Button
import androidx.wear.compose.material.ButtonDefaults
import androidx.wear.compose.material.Icon
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.SwipeToDismissBox
import androidx.wear.compose.material.Text
import androidx.wear.compose.material.dialog.Alert
import androidx.wear.compose.material.dialog.Dialog
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/** Asks for what a workout needs, then runs [then]. */
typealias RequestStart = (sport: WearSport, outdoor: Boolean, then: () -> Unit) -> Unit

class MainActivity : ComponentActivity() {
  /** What to run once the permission answer comes back. */
  private var pending: (() -> Unit)? = null

  private val permissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
    val then = pending ?: return@registerForActivityResult
    pending = null
    if (hasSensors()) then() else ExerciseService.failed(getString(R.string.error_permissions))
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    ExerciseService.loadProfile(this)
    RouteStore.load(this)
    lifecycleScope.launch { RouteStore.refresh(this@MainActivity) }
    RecentSports.load(this)
    lifecycleScope.launch { RecentSports.refresh(this@MainActivity) }
    ExerciseService.recover(this)
    handle(intent)
    setContent { App(requestStart = ::withPermissions) }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    handle(intent)
  }

  /**
   * The phone opened `ascensis-wear://start?type=running&outdoor=1[&route=<id>]`: start at once, no countdown.
   * A route the phone picked is followed when this watch already has it (the phone syncs the list ahead).
   */
  private fun handle(intent: Intent?) {
    val uri = intent?.data ?: return
    if (uri.scheme != Paths.START_SCHEME || uri.host != "start") return
    val sport = WearSport.forTypeKey(uri.getQueryParameter("type")) ?: return
    val route = RouteStore.route(uri.getQueryParameter("route"))?.takeIf { sport.tracksDistance && sameRouteFamily(it.typeKey, sport.typeKey) }
    val outdoor = uri.getQueryParameter("outdoor") == "1" || route != null
    withPermissions(sport, outdoor) { ExerciseService.start(this, sport, outdoor, route) }
  }

  private fun withPermissions(sport: WearSport, outdoor: Boolean, then: () -> Unit) {
    if (ExerciseService.ui.value.isActive) return
    val wanted = buildList {
      add(heartRatePermission)
      add(Manifest.permission.ACTIVITY_RECOGNITION)
      if (outdoor && sport.hasOutdoorChoice) add(Manifest.permission.ACCESS_FINE_LOCATION)
      if (Build.VERSION.SDK_INT >= 33) add(Manifest.permission.POST_NOTIFICATIONS)
    }.filter { !granted(it) }
    if (wanted.isEmpty()) return then()
    pending = then
    permissions.launch(wanted.toTypedArray())
  }

  /** Wear OS 6 (API 36) replaced BODY_SENSORS with the Health Connect-style permission. */
  private val heartRatePermission get() = if (Build.VERSION.SDK_INT >= 36) "android.permission.health.READ_HEART_RATE" else Manifest.permission.BODY_SENSORS

  private fun granted(permission: String) = ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

  private fun hasSensors() = granted(heartRatePermission) || granted(Manifest.permission.ACTIVITY_RECOGNITION)
}

/** Material icons standing in for the Apple Watch app's SF Symbols. */
private fun iconFor(sport: WearSport): ImageVector = when (sport.typeKey) {
  "running" -> Icons.AutoMirrored.Rounded.DirectionsRun
  "walking" -> Icons.AutoMirrored.Rounded.DirectionsWalk
  "cycling" -> Icons.AutoMirrored.Rounded.DirectionsBike
  "football" -> Icons.Rounded.SportsSoccer
  "basketball" -> Icons.Rounded.SportsBasketball
  "strength_training" -> Icons.Rounded.FitnessCenter
  "hiit" -> Icons.Rounded.Bolt
  "tennis" -> Icons.Rounded.SportsTennis
  // No padel paddle in Material icons; a solid bat and ball reads closer than a second racket.
  "padel" -> Icons.Rounded.SportsCricket
  "bjj" -> Icons.Rounded.SportsMartialArts
  "martial_arts" -> Icons.Rounded.SportsMma
  "volleyball" -> Icons.Rounded.SportsVolleyball
  "rugby" -> Icons.Rounded.SportsRugby
  "handball" -> Icons.Rounded.SportsHandball
  "rowing" -> Icons.Rounded.Rowing
  "climbing" -> Icons.Rounded.Landscape
  "yoga" -> Icons.Rounded.SelfImprovement
  "mobility" -> Icons.Rounded.AccessibilityNew
  "core_training" -> Icons.Rounded.SportsGymnastics
  else -> Icons.Rounded.Sports
}

@Composable
private fun App(requestStart: RequestStart) {
  val ui by ExerciseService.ui.collectAsState()
  var chosen by remember { mutableStateOf<WearSport?>(null) }
  // Once a workout runs (from here or from the phone), going back lands on the ring, not the start screen.
  LaunchedEffect(ui.isActive) { if (ui.isActive) chosen = null }
  MaterialTheme {
    Box(Modifier.fillMaxSize().background(Palette.bg)) {
      val summary = ui.summary
      val sport = chosen
      when {
        summary != null -> SummaryScreen(summary)
        ui.isActive -> RecordingScreen(ui)
        sport != null -> SwipeToDismissBox(onDismissed = { chosen = null }) { isBackground ->
          if (isBackground) Box(Modifier.fillMaxSize().background(Palette.bg)) else PreStartScreen(sport, onBack = { chosen = null }, requestStart = requestStart)
        }
        else -> SportRing(ui.error, onChoose = { chosen = it })
      }
    }
  }
}

// region choosing a sport: the ring

/**
 * The sports sit on a ring around the Ascensis emblem. The crown or bezel turns it
 * (a vertical drag does too); the chosen sport sits at three o'clock, in gold, and is
 * named in the middle.
 *
 * The ring turns continuously: every sport's place is worked out from an animated
 * position, so the icons glide round on a spring and the gold highlight and size pass
 * from one sport to the next as they cross three o'clock, instead of jumping.
 */
@Composable
private fun SportRing(error: String?, onChoose: (WearSport) -> Unit) {
  // Recent sports first: the most recent sits at three o'clock when the ring opens.
  val recent by RecentSports.keys.collectAsState()
  val sports = remember(recent) { RecentSports.ordered(WearSport.all, recent) }
  val count = sports.size
  var turns by rememberSaveable { mutableIntStateOf(0) }
  // A new order (a sport just used, or the phone's list) opens on the newest sport again.
  LaunchedEffect(sports) { if (sports.isNotEmpty() && turns != 0) turns = 0 }
  var accumulated by remember { mutableFloatStateOf(0f) }
  val selected = Math.floorMod(turns, count)
  val position by animateFloatAsState(turns.toFloat(), animationSpec = spring(dampingRatio = 0.78f, stiffness = 260f), label = "ring")
  val focus = remember { FocusRequester() }
  val haptics = LocalHapticFeedback.current
  val density = LocalDensity.current

  fun turn(by: Int) {
    if (by == 0) return
    turns += by
    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
  }

  fun scroll(pixels: Float, step: Float) {
    accumulated += pixels
    val steps = (accumulated / step).toInt()
    if (steps != 0) {
      accumulated -= steps * step
      turn(steps)
    }
  }

  LaunchedEffect(Unit) { focus.requestFocus() }

  BoxWithConstraints(
    modifier = Modifier
      .fillMaxSize()
      .onRotaryScrollEvent {
        // About one sport per crown detent on the emulator; not yet checked on a real crown or bezel.
        scroll(it.verticalScrollPixels, 96f)
        true
      }
      .focusRequester(focus)
      .focusable()
      .pointerInput(Unit) { detectVerticalDragGestures { _, drag -> scroll(-drag, 36f) } },
    contentAlignment = Alignment.Center,
  ) {
    val size = min(maxWidth.value, maxHeight.value).dp
    // Smaller than on Apple Watch: a round screen clips the enlarged selection at three o'clock.
    val radius = size * 0.355f
    val icon = size * 0.16f
    for (index in sports.indices) {
      // Where this sport is relative to three o'clock, in slots (fractional while turning), wrapped round the ring.
      var offset = (index - position) % count
      if (offset >= count / 2f) offset -= count
      if (offset < -count / 2f) offset += count
      val distance = abs(offset)
      // Both sides meet at nine o'clock; anything past four slots fades out so they never overlap there.
      if (distance >= 5f) continue
      val sport = sports[index]
      val angle = Math.toRadians(offset * 36.0)
      // 1 at three o'clock, 0 a slot or more away: the highlight blends across.
      val emphasis = (1f - distance).coerceIn(0f, 1f)
      val scale = lerp(1f - distance * 0.04f, 1.18f, emphasis)
      Box(
        modifier = Modifier
          .offset(x = radius * cos(angle).toFloat(), y = radius * sin(angle).toFloat())
          .size(icon)
          .graphicsLayer {
            scaleX = scale
            scaleY = scale
            alpha = (1f - distance * 0.11f).coerceIn(0f, 1f) * (5f - distance).coerceIn(0f, 1f)
          }
          .clip(CircleShape)
          .background(lerp(Palette.surfaceRaised, Palette.gold, emphasis))
          .border(1.dp, lerp(Palette.lineStrong, Palette.gold, emphasis), CircleShape)
          .clickable { turn(Math.round(offset)) },
        contentAlignment = Alignment.Center,
      ) {
        Icon(iconFor(sport), contentDescription = stringResource(sport.name), tint = lerp(Palette.textMuted, Palette.bg, emphasis), modifier = Modifier.size(icon * 0.48f))
      }
    }
    // The emblem in a gold ring, with the chosen sport's name. Small enough that the
    // enlarged selection at three o'clock keeps clear of it.
    Column(
      modifier = Modifier
        .size(size * 0.44f)
        .clip(CircleShape)
        .background(Palette.surface)
        .border(2.dp, Palette.gold, CircleShape)
        .clickable { onChoose(sports[selected]) }
        .padding(size * 0.035f),
      horizontalAlignment = Alignment.CenterHorizontally,
      verticalArrangement = Arrangement.Center,
    ) {
      Icon(
        painterResource(R.drawable.ascensis_emblem),
        contentDescription = stringResource(R.string.app_name),
        tint = Palette.text,
        modifier = Modifier.size(size * 0.1f),
      )
      // The name slides in from the side the ring is turning towards.
      AnimatedContent(
        targetState = turns,
        transitionSpec = {
          val down = targetState > initialState
          (fadeIn(tween(220, delayMillis = 60)) + slideInVertically(tween(260)) { h -> if (down) h / 3 else -h / 3 })
            .togetherWith(fadeOut(tween(140)) + slideOutVertically(tween(200)) { h -> if (down) -h / 3 else h / 3 })
            .using(SizeTransform(clip = false))
        },
        label = "sport name",
      ) { target ->
        Text(
          stringResource(sports[Math.floorMod(target, count)].name),
          color = Palette.text,
          fontSize = with(density) { (size * 0.072f).toSp() },
          fontWeight = FontWeight.Light,
          textAlign = TextAlign.Center,
          maxLines = 2,
          lineHeight = with(density) { (size * 0.08f).toSp() },
          modifier = Modifier.padding(vertical = 2.dp),
        )
      }
      TrackedLabel(stringResource(R.string.start), color = Palette.gold)
    }
    if (error != null) {
      Text(
        error,
        color = Palette.danger,
        fontSize = 11.sp,
        textAlign = TextAlign.Center,
        modifier = Modifier.align(Alignment.BottomCenter).padding(horizontal = 28.dp, vertical = 8.dp),
      )
    }
  }
}

// endregion

// region before starting

@Composable
private fun PreStartScreen(sport: WearSport, onBack: () -> Unit, requestStart: RequestStart) {
  var outdoor by rememberSaveable { mutableStateOf(true) }
  var countdown by remember { mutableStateOf<Int?>(null) }
  var pickingRoute by remember { mutableStateOf(false) }
  var route by remember { mutableStateOf<SavedRoute?>(null) }
  val savedRoutes by RouteStore.routes.collectAsState()
  val routeChoices = remember(savedRoutes, sport) { RouteStore.routesFor(sport) }
  val context = LocalContext.current
  val haptics = LocalHapticFeedback.current
  BackHandler(enabled = countdown == null && !pickingRoute) { onBack() }

  /** Starts now or after the countdown; a route is always followed outdoors. */
  fun begin(withRoute: SavedRoute?) {
    route = withRoute
    val gps = (outdoor || withRoute != null) && sport.hasOutdoorChoice
    requestStart(sport, gps) {
      if (sport.countsDown) countdown = 3 else ExerciseService.start(context, sport, gps, withRoute)
    }
  }

  // 3 · 2 · 1 for sports timed from the first second, then the workout starts (its clock starts at the end, not the tap).
  LaunchedEffect(countdown) {
    val n = countdown ?: return@LaunchedEffect
    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
    delay(1000)
    if (n > 1) {
      countdown = n - 1
    } else {
      haptics.performHapticFeedback(HapticFeedbackType.LongPress)
      ExerciseService.start(context, sport, (outdoor || route != null) && sport.hasOutdoorChoice, route)
    }
  }

  if (pickingRoute && countdown == null) {
    RouteListScreen(routeChoices, onBack = { pickingRoute = false }) {
      pickingRoute = false
      begin(it)
    }
    return
  }

  Box(Modifier.fillMaxSize().background(Palette.bg), contentAlignment = Alignment.Center) {
    val n = countdown
    if (n != null) {
      Countdown(n)
    } else {
      Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        TrackedLabel(stringResource(sport.name), color = Palette.gold)
        // Three buttons (with Route) are smaller, so the outer ones clear the round edge.
        val buttonSize = if (routeChoices.isEmpty()) 62.dp else 52.dp
        Row(horizontalArrangement = Arrangement.spacedBy(if (routeChoices.isEmpty()) 14.dp else 8.dp)) {
          // Saved routes for this sport: pick one and the watch guides along it.
          if (routeChoices.isNotEmpty()) {
            RoundAction(icon = Icons.Rounded.Route, label = stringResource(R.string.route), filled = false, tint = Palette.lume, size = buttonSize) { pickingRoute = true }
          }
          if (sport.hasOutdoorChoice) {
            RoundAction(
              icon = if (outdoor) Icons.Rounded.LocationOn else Icons.Rounded.Home,
              label = stringResource(if (outdoor) R.string.outdoor else R.string.indoor),
              filled = false,
              size = buttonSize,
            ) { outdoor = !outdoor }
          }
          RoundAction(icon = Icons.Rounded.FiberManualRecord, label = stringResource(R.string.start), filled = true, size = buttonSize) { begin(null) }
        }
        if (sport.hasOutdoorChoice) {
          Text(stringResource(if (outdoor) R.string.gps_route else if (sport.tracksDistance) R.string.distance_motion else R.string.indoor_no_gps), fontSize = 12.sp, color = Palette.textFaint)
        }
      }
    }
  }
}

@Composable
private fun Countdown(value: Int) {
  val progress by animateFloatAsState((4 - value) / 3f, animationSpec = tween(1000, easing = LinearEasing), label = "countdown")
  Box(Modifier.fillMaxSize().padding(18.dp), contentAlignment = Alignment.Center) {
    Canvas(Modifier.fillMaxSize()) {
      val stroke = 3.dp.toPx()
      val inset = stroke / 2
      val arcSize = androidx.compose.ui.geometry.Size(size.minDimension - stroke, size.minDimension - stroke)
      val topLeft = Offset((size.width - arcSize.width) / 2, (size.height - arcSize.height) / 2)
      drawCircle(Palette.line, radius = size.minDimension / 2 - inset, style = Stroke(stroke))
      drawArc(Palette.gold, startAngle = -90f, sweepAngle = 360f * progress, useCenter = false, topLeft = topLeft, size = arcSize, style = Stroke(stroke, cap = StrokeCap.Round))
    }
    Text("$value", style = Type.number(72.sp).copy(color = Palette.gold))
  }
}

/** A big round control with its label underneath, like the start screen of a session. */
@Composable
private fun RoundAction(icon: ImageVector, label: String, filled: Boolean, tint: Color = Palette.gold, size: Dp = 62.dp, onClick: () -> Unit) {
  Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
    Box(
      modifier = Modifier
        .size(size)
        .clip(CircleShape)
        .background(if (filled) tint else Palette.surfaceRaised)
        .border(if (filled) 0.dp else 1.5.dp, tint, CircleShape)
        .clickable(onClick = onClick),
      contentAlignment = Alignment.Center,
    ) {
      Icon(icon, contentDescription = label, tint = if (filled) Palette.bg else tint, modifier = Modifier.size(24.dp))
    }
    Text(label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Palette.text)
  }
}

// endregion

// region recording

private enum class MetricPage(val title: Int) {
  AVERAGE_PACE(R.string.avg_pace),
  CURRENT_PACE(R.string.pace),
  HEART_RATE(R.string.heart_rate),
  DISTANCE(R.string.distance),
  ROUTE_PROGRESS(R.string.to_go),
  MAP(R.string.route),
  ENERGY(R.string.energy),
  TIME(R.string.time),
}

/**
 * One page per metric, turned with the crown. Every page has the same frame:
 * status and time on top, one big number in the middle, two small ones and the
 * pause control at the bottom.
 */
@Composable
private fun RecordingScreen(ui: WorkoutUi) {
  val pages = when {
    ui.sport?.outdoorTracking == true && ui.outdoor -> listOf(MetricPage.HEART_RATE, MetricPage.DISTANCE, MetricPage.MAP, MetricPage.ENERGY, MetricPage.TIME)
    ui.sport?.tracksDistance != true -> listOf(MetricPage.HEART_RATE, MetricPage.ENERGY, MetricPage.TIME)
    // Following a route: where you are on it first, then the map (as on Apple Watch).
    ui.plannedRoute != null -> listOf(MetricPage.ROUTE_PROGRESS, MetricPage.MAP, MetricPage.AVERAGE_PACE, MetricPage.CURRENT_PACE, MetricPage.HEART_RATE, MetricPage.DISTANCE)
    else -> listOf(MetricPage.AVERAGE_PACE, MetricPage.CURRENT_PACE, MetricPage.HEART_RATE, MetricPage.DISTANCE, MetricPage.MAP)
  }
  val pager = rememberPagerState { pages.size }
  var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
  var confirmEnd by remember { mutableStateOf(false) }
  LaunchedEffect(Unit) {
    while (true) {
      now = System.currentTimeMillis()
      delay(1000)
    }
  }
  Box(Modifier.fillMaxSize().background(Palette.bg)) {
    VerticalPager(state = pager, modifier = Modifier.fillMaxSize()) { page ->
      if (pages[page] == MetricPage.MAP) LiveMapScreen(ui, ui.elapsedMs(now) / 1000.0) else MetricScreen(pages[page], ui, now, onEnd = { confirmEnd = true })
    }
    PageDots(count = pages.size, current = pager.currentPage, modifier = Modifier.align(Alignment.CenterEnd).padding(end = 5.dp))
  }
  if (confirmEnd) {
    // The exercise is still paused underneath (End only shows while paused), so nothing is lost until Save or Discard.
    EndReviewScreen(
      ui = ui,
      elapsedSec = ui.elapsedMs(now) / 1000,
      onSave = {
        confirmEnd = false
        ExerciseService.instance?.end()
      },
      onKeepGoing = { confirmEnd = false },
      onDiscard = {
        confirmEnd = false
        ExerciseService.instance?.discard()
      },
    )
  }
}

private enum class ReviewStage { REVIEW, CONFIRM_DISCARD }

/**
 * Shown when the athlete taps End: what they did, then three labelled choices. Save is the one big gold button on top;
 * Discard is last, red and outlined, and asks once more. Back never destroys anything: it keeps going.
 */
@Composable
private fun EndReviewScreen(ui: WorkoutUi, elapsedSec: Long, onSave: () -> Unit, onKeepGoing: () -> Unit, onDiscard: () -> Unit) {
  var stage by remember { mutableStateOf(ReviewStage.REVIEW) }
  BackHandler { if (stage == ReviewStage.CONFIRM_DISCARD) stage = ReviewStage.REVIEW else onKeepGoing() }
  val tooShort = elapsedSec < ExerciseService.SHORT_WORKOUT_SEC
  ScalingLazyColumn(
    modifier = Modifier.fillMaxSize().background(Palette.bg),
    autoCentering = null,
    contentPadding = PaddingValues(start = 22.dp, end = 22.dp, top = 18.dp, bottom = 40.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.spacedBy(6.dp),
  ) {
    if (stage == ReviewStage.REVIEW) {
      item { TrackedLabel(stringResource(R.string.review_title), color = Palette.gold) }
      item { Text(Format.clock(elapsedSec.toDouble()), style = Type.number(30.sp)) }
      item {
        val parts = buildList {
          if (ui.tracksDistance && ui.distanceM > 0) Format.distance(ui.distanceM).let { (v, u) -> add("$v $u") }
          add("${ui.energyKcal.toInt()} kcal")
        }
        Text(parts.joinToString("  ·  "), fontSize = 13.sp, color = Palette.textMuted, textAlign = TextAlign.Center)
      }
      if (tooShort) item {
        Text(stringResource(R.string.short_workout_hint), fontSize = 12.sp, color = Palette.textFaint, textAlign = TextAlign.Center)
      }
      item { ReviewButton(stringResource(R.string.save), Icons.Rounded.Check, ReviewTone.PRIMARY, onSave) }
      item { ReviewButton(stringResource(R.string.keep_going), Icons.Rounded.PlayArrow, ReviewTone.NEUTRAL, onKeepGoing) }
      // Apart from the others, so a thumb aiming at Save or Keep going does not land on it.
      item { Spacer(Modifier.height(10.dp)) }
      item { ReviewButton(stringResource(R.string.discard), Icons.Rounded.Delete, ReviewTone.DANGER) { stage = ReviewStage.CONFIRM_DISCARD } }
    } else {
      item { TrackedLabel(stringResource(R.string.discard_title), color = Palette.danger) }
      item { Text(stringResource(R.string.discard_hint), fontSize = 13.sp, color = Palette.textMuted, textAlign = TextAlign.Center) }
      // The safe answer is first and gold; the destructive one is last.
      item { ReviewButton(stringResource(R.string.keep_workout), Icons.Rounded.Check, ReviewTone.PRIMARY) { stage = ReviewStage.REVIEW } }
      item { Spacer(Modifier.height(10.dp)) }
      item { ReviewButton(stringResource(R.string.discard), Icons.Rounded.Delete, ReviewTone.DANGER, onDiscard) }
    }
  }
}

private enum class ReviewTone { PRIMARY, NEUTRAL, DANGER }

@Composable
private fun ReviewButton(label: String, icon: ImageVector, tone: ReviewTone, onClick: () -> Unit) {
  val fill = if (tone == ReviewTone.PRIMARY) Palette.gold else Color.Transparent
  val content = when (tone) {
    ReviewTone.PRIMARY -> Palette.bg
    ReviewTone.NEUTRAL -> Palette.text
    ReviewTone.DANGER -> Palette.danger
  }
  val border = when (tone) {
    ReviewTone.PRIMARY -> Palette.gold
    ReviewTone.NEUTRAL -> Palette.lineStrong
    ReviewTone.DANGER -> Palette.danger
  }
  Row(
    modifier = Modifier
      .fillMaxWidth()
      .height(44.dp)
      .clip(RoundedCornerShape(50))
      .background(fill)
      .border(1.5.dp, border, RoundedCornerShape(50))
      .clickable(role = Role.Button, onClick = onClick),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
  ) {
    Icon(icon, contentDescription = null, tint = content, modifier = Modifier.size(20.dp))
    Text(label, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = content, maxLines = 1)
  }
}

@Composable
private fun PageDots(count: Int, current: Int, modifier: Modifier = Modifier) {
  Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
    repeat(count) { i ->
      Box(Modifier.size(if (i == current) 5.dp else 4.dp).clip(CircleShape).background(if (i == current) Palette.gold else Palette.lineStrong))
    }
  }
}

@Composable
private fun MetricScreen(metric: MetricPage, ui: WorkoutUi, now: Long, onEnd: () -> Unit) {
  val elapsed = ui.elapsedMs(now) / 1000.0
  // Round screens: the status block is centred and the bottom row inset, where the circle is narrowest.
  Column(Modifier.fillMaxSize().padding(start = 24.dp, end = 24.dp, top = 22.dp, bottom = 14.dp)) {
    StatusHeader(ui, elapsed)
    Text(stringResource(metric.title), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Palette.textMuted, modifier = Modifier.padding(top = 6.dp))
    Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.CenterEnd) {
      when (metric) {
        MetricPage.ROUTE_PROGRESS -> RouteProgressBlock(ui)
        MetricPage.MAP -> Unit
        MetricPage.HEART_RATE -> HeartRateBlock(ui)
        MetricPage.AVERAGE_PACE -> Format.pace(ui.averagePaceSecPerKm(now)).let { BigValue(it.first, it.second) }
        MetricPage.CURRENT_PACE -> Format.pace(ui.currentPaceSecPerKm).let { BigValue(it.first, it.second) }
        MetricPage.DISTANCE -> Format.distance(ui.distanceM).let { BigValue(it.first, it.second) }
        MetricPage.ENERGY -> BigValue("${ui.energyKcal.toInt()}", "kcal")
        MetricPage.TIME -> BigValue(Format.clock(elapsed), "")
      }
    }
    Hairline()
    BottomRow(ui, onEnd, Modifier.padding(top = 5.dp, start = 10.dp, end = 10.dp))
  }
}

/** RECORDING / PAUSED and the active time, over a gold rule. */
@Composable
private fun StatusHeader(ui: WorkoutUi, elapsed: Double) {
  val paused = ui.phase == Phase.PAUSED
  val tint = if (paused) Palette.lume else Palette.gold
  val status = when (ui.phase) {
    Phase.PAUSED -> R.string.paused
    Phase.ENDING -> R.string.saving
    Phase.STARTING -> R.string.starting
    else -> R.string.recording
  }
  Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
      Box(Modifier.size(6.dp).clip(CircleShape).background(tint))
      TrackedLabel(stringResource(status), color = tint)
    }
    Text(Format.clock(elapsed), style = Type.figure(20.sp))
    Hairline(color = if (paused) Palette.lume.copy(alpha = 0.6f) else Palette.gold.copy(alpha = 0.7f))
  }
}

@Composable
internal fun BigValue(value: String, unit: String) {
  Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
    Text(value, style = Type.number(52.sp), maxLines = 1, modifier = Modifier.alignByBaseline())
    if (unit.isNotEmpty()) {
      Text(unit, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = Palette.textMuted, modifier = Modifier.alignByBaseline().padding(start = 3.dp))
    }
  }
}

/** Heart rate with its zone: five segments, lavender into gold, the current one lit. */
@Composable
private fun HeartRateBlock(ui: WorkoutUi) {
  val zone = ui.heartRateZone
  Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
    // The zone label sits beside the number: below the bar it would not fit a round screen.
    Box(Modifier.fillMaxWidth()) {
      if (zone > 0) TrackedLabel(stringResource(R.string.zone, zone), color = Palette.zones[zone - 1], modifier = Modifier.align(Alignment.BottomStart).padding(bottom = 12.dp))
      BigValue(if (ui.heartRate > 0) "${ui.heartRate.toInt()}" else "--", "bpm")
    }
    // No number: say why (permission off, watch loose, or still looking).
    if (ui.heartRate <= 0 || ui.heartRateSensor == HeartRateSensor.NO_CONTACT) {
      val hint = when (ui.heartRateSensor) {
        HeartRateSensor.DENIED -> R.string.hr_denied
        HeartRateSensor.NO_CONTACT -> R.string.hr_no_contact
        else -> R.string.hr_searching
      }
      Text(stringResource(hint), fontSize = 11.sp, color = if (ui.heartRateSensor == HeartRateSensor.SEARCHING) Palette.textFaint else Palette.danger, textAlign = TextAlign.End, modifier = Modifier.fillMaxWidth())
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
      for (z in 1..5) {
        val color = Palette.zones[z - 1]
        Box(Modifier.weight(1f).height(if (z == zone) 6.dp else 4.dp).clip(RoundedCornerShape(50)).background(if (z == zone) color else color.copy(alpha = 0.22f)))
      }
    }
  }
}

/** Two small figures and the pause control; paused, it offers end and resume instead. */
@Composable
private fun BottomRow(ui: WorkoutUi, onEnd: () -> Unit, modifier: Modifier = Modifier) {
  if (ui.phase == Phase.PAUSED) {
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally)) {
      SmallRound(Icons.Rounded.Close, stringResource(R.string.end), Palette.danger, filled = false, onClick = onEnd)
      SmallRound(Icons.Rounded.PlayArrow, stringResource(R.string.resume), Palette.gold, filled = true) { ExerciseService.instance?.resume() }
    }
    return
  }
  Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
    if (ui.tracksDistance) {
      val (value, unit) = Format.distance(ui.distanceM)
      SmallFigure(value, unit, heart = false)
    } else {
      SmallFigure("${ui.energyKcal.toInt()}", "kcal", heart = false)
    }
    Spacer(Modifier.weight(1f))
    SmallRound(Icons.Rounded.Pause, stringResource(R.string.pause), Palette.gold, filled = true, enabled = ui.phase == Phase.RUNNING) { ExerciseService.instance?.pause() }
    Spacer(Modifier.weight(1f))
    SmallFigure(if (ui.heartRate > 0) "${ui.heartRate.toInt()}" else "--", null, heart = true)
  }
}

@Composable
internal fun SmallFigure(value: String, unit: String?, heart: Boolean) {
  Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
    Text(value, style = Type.figure(19.sp))
    if (unit != null) Text(unit, fontSize = 11.sp, fontWeight = FontWeight.Medium, color = Palette.textFaint, maxLines = 1, softWrap = false)
    if (heart) Icon(Icons.Rounded.Favorite, contentDescription = null, tint = Palette.danger, modifier = Modifier.size(11.dp))
  }
}

@Composable
private fun SmallRound(icon: ImageVector, label: String, tint: Color, filled: Boolean, enabled: Boolean = true, onClick: () -> Unit) {
  Box(
    modifier = Modifier
      .size(42.dp)
      .clip(CircleShape)
      .background(if (filled) tint else Palette.surfaceRaised)
      .border(if (filled) 0.dp else 1.5.dp, tint, CircleShape)
      .clickable(enabled = enabled, onClick = onClick)
      .graphicsLayer { alpha = if (enabled) 1f else 0.5f },
    contentAlignment = Alignment.Center,
  ) {
    Icon(icon, contentDescription = label, tint = if (filled) Palette.bg else tint, modifier = Modifier.size(20.dp))
  }
}

// endregion

// region after the workout

/** Centred and stacked, label over value: a round screen has no room for a label column. */
@Composable
private fun SummaryScreen(summary: Summary) {
  ScalingLazyColumn(
    modifier = Modifier.fillMaxSize().background(Palette.bg),
    autoCentering = null,
    contentPadding = PaddingValues(start = 24.dp, end = 24.dp, top = 30.dp, bottom = 36.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.spacedBy(6.dp),
  ) {
    item { TrackedLabel(stringResource(R.string.session_complete), color = Palette.gold) }
    item {
      Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(iconFor(summary.sport), contentDescription = null, tint = Palette.gold, modifier = Modifier.size(18.dp))
        Text(stringResource(summary.sport.name), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Palette.text)
      }
    }
    summary.routeName?.let { name ->
      item {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
          Icon(if (summary.routeCompleted) Icons.Rounded.Flag else Icons.Rounded.Route, contentDescription = null, tint = Palette.lume, modifier = Modifier.size(12.dp))
          Text(name, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = Palette.lume, maxLines = 1)
        }
      }
      // A completed route faster than the best before it (or the first time round) is a new best.
      if (summary.routeCompleted && summary.sent && (summary.previousBestSec?.let { summary.durationSec < it } != false)) {
        item { TrackedLabel(stringResource(R.string.new_best), color = Palette.gold) }
      }
    }
    item { Text(Format.clock(summary.durationSec), style = Type.number(44.sp)) }
    item { Hairline(color = Palette.gold.copy(alpha = 0.7f), modifier = Modifier.padding(horizontal = 12.dp)) }
    if (summary.distanceM > 0) {
      item {
        val (value, unit) = Format.distance(summary.distanceM)
        SummaryStat(stringResource(R.string.distance)) { SmallFigure(value, unit, heart = false) }
      }
      // Pace is for run, walk and ride; a football match shows distance covered only.
      if (summary.sport.tracksDistance) item {
        val (value, unit) = Format.pace(summary.durationSec / (summary.distanceM / 1000))
        SummaryStat(stringResource(R.string.avg_pace)) { SmallFigure(value, unit, heart = false) }
      }
    }
    summary.elevationGainM?.let { climb ->
      item { SummaryStat(stringResource(R.string.climb)) { SmallFigure(Format.climb(climb), null, heart = false) } }
    }
    summary.averageHeartRate?.let { hr ->
      item { SummaryStat(stringResource(R.string.avg_heart_rate)) { SmallFigure("${hr.toInt()}", null, heart = true) } }
    }
    item { SummaryStat(stringResource(R.string.energy)) { SmallFigure("${summary.energyKcal.toInt()}", "kcal", heart = false) } }
    item {
      Text(
        stringResource(if (summary.sent) R.string.sent_to_phone else R.string.not_sent),
        fontSize = 12.sp,
        color = Palette.textFaint,
        textAlign = TextAlign.Center,
        modifier = Modifier.padding(vertical = 4.dp),
      )
    }
    item {
      Box(
        modifier = Modifier
          .fillMaxWidth()
          .clip(RoundedCornerShape(50))
          .background(Palette.gold)
          .clickable { ExerciseService.dismissSummary() }
          .padding(vertical = 10.dp),
        contentAlignment = Alignment.Center,
      ) {
        Text(stringResource(R.string.done), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Palette.bg)
      }
    }
  }
}

@Composable
private fun SummaryStat(label: String, figure: @Composable () -> Unit) {
  Column(horizontalAlignment = Alignment.CenterHorizontally) {
    TrackedLabel(label)
    figure()
  }
}

// endregion
