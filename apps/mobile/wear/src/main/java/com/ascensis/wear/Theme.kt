package com.ascensis.wear

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material.Text
import java.util.Locale

/**
 * Ascensis on the wrist, as on Apple Watch (targets/watch/Theme.swift): the app's
 * dark palette, the logo's gold ring as the main shape, lavender as the second
 * accent, small tracked uppercase labels and thin tabular numbers.
 */
object Palette {
  val bg = Color(0xFF0B0D14)
  val surface = Color(0xFF15141D)
  val surfaceRaised = Color(0xFF1E1C28)
  val line = Color(0xFF2A2735)
  val lineStrong = Color(0xFF3E3A4C)
  val text = Color(0xFFEEEAF2)
  val textMuted = Color(0xFFB1A9BD)
  val textFaint = Color(0xFF8A8398)
  val gold = Color(0xFFF2C97F)
  val goldDeep = Color(0xFFD4AA62)
  val lume = Color(0xFFB7A6C3)
  val danger = Color(0xFFE08A80)

  /** Zone 1 → 5, lavender rising into gold. */
  val zones = listOf(Color(0xFF7E7391), lume, Color(0xFFD6BC9E), gold, danger)
}

object Type {
  /** A big live number: thin and tabular so it does not jump as it changes. */
  fun number(size: TextUnit) = TextStyle(fontSize = size, fontWeight = FontWeight.Thin, fontFeatureSettings = "tnum", color = Palette.text)
  fun figure(size: TextUnit) = TextStyle(fontSize = size, fontWeight = FontWeight.Light, fontFeatureSettings = "tnum", color = Palette.text)
}

/** The app's label style: 11 sp medium, uppercase, tracked. */
@Composable
fun TrackedLabel(text: String, color: Color = Palette.textFaint, modifier: Modifier = Modifier) {
  Text(
    text.uppercase(Locale.getDefault()),
    modifier = modifier,
    color = color,
    fontSize = 11.sp,
    fontWeight = FontWeight.Medium,
    letterSpacing = 1.2.sp,
    maxLines = 1,
    overflow = TextOverflow.Ellipsis,
  )
}

/** The hairline rule used between blocks in the app. */
@Composable
fun Hairline(color: Color = Palette.lineStrong, modifier: Modifier = Modifier) {
  Box(modifier.fillMaxWidth().height(1.dp).background(color))
}

object Format {
  val usesMiles get() = Locale.getDefault().country in setOf("US", "LR", "MM")

  fun clock(seconds: Double): String {
    val s = maxOf(0L, seconds.toLong())
    return if (s >= 3600) String.format(Locale.ROOT, "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) else String.format(Locale.ROOT, "%02d:%02d", s / 60, s % 60)
  }

  /** Distance value and its unit, separately so the unit can be drawn smaller. */
  fun distance(meters: Double): Pair<String, String> {
    val value = if (usesMiles) meters / 1609.344 else meters / 1000
    return String.format(Locale.getDefault(), "%.2f", value) to (if (usesMiles) "mi" else "km")
  }

  /** Climb, in feet where distances are in miles. */
  fun climb(meters: Double): String = if (usesMiles) "${Math.round(meters * 3.28084)} ft" else "${Math.round(meters)} m"

  fun pace(secPerKm: Double?): Pair<String, String> {
    val unit = if (usesMiles) "/mi" else "/km"
    if (secPerKm == null || !secPerKm.isFinite() || secPerKm <= 0) return "--:--" to unit
    val perUnit = Math.round(if (usesMiles) secPerKm * 1.609344 else secPerKm)
    if (perUnit >= 3600) return "--:--" to unit
    return String.format(Locale.ROOT, "%d:%02d", perUnit / 60, perUnit % 60) to unit
  }
}
