package com.ascensis.wear

import org.junit.Assert.assertEquals
import org.junit.Test

/** The phone decodes the live route with the engine's `decodePolyline`, so the watch must encode exactly as the engine does. */
class PolylineTest {
  @Test
  fun matchesTheEngineEncoder() {
    val points = listOf(
      38.5 to -120.2, 40.7 to -120.95, 43.252 to -126.453,
      38.722345 to -9.139875, 38.7223449 to -9.1398751,
      -33.868765 to 151.209295, 0.0 to 0.0, 0.000005 to -0.000005,
    )
    // Output of packages/engine encodePolyline for the same points (also what the Apple Watch encoder gives).
    assertEquals("_p~iF~ps|U_ulLnnqC_mqNvxq`@jusZav_kU?@l}`zLkeuq]y~umEba|y[A?", encodePolyline(points))
  }

  @Test
  fun emptyRouteIsEmpty() = assertEquals("", encodePolyline(emptyList()))
}
