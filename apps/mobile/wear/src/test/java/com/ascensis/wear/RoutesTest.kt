package com.ascensis.wear

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RoutesTest {
  /** A straight 1 km line north from Lisbon, a point every ~11 m. */
  private val line = (0..90).map { 38.72 + it * 0.0001 to -9.14 }

  @Test
  fun decodesWhatItEncodes() {
    val decoded = decodePolyline(encodePolyline(line))
    assertEquals(line.size, decoded.size)
    decoded.zip(line).forEach { (a, b) ->
      assertEquals(b.first, a.first, 1e-5)
      assertEquals(b.second, a.second, 1e-5)
    }
  }

  @Test
  fun decodesTheEnginePolyline() {
    // Google's documented example, which the engine's decodePolyline gives too.
    val points = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@")
    assertEquals(listOf(38.5 to -120.2, 40.7 to -120.95, 43.252 to -126.453), points)
  }

  @Test
  fun badPolylineStopsInsteadOfThrowing() {
    assertTrue(decodePolyline("~~~~").size <= 1)
  }

  @Test
  fun guideMeasuresProgressAndDistanceOff() {
    val guide = RouteGuide.of(line)!!
    assertEquals(1001.0, guide.totalM, 15.0)
    val halfway = guide.locate(38.7245, -9.14)
    assertEquals(500.0, halfway.alongM, 15.0)
    assertTrue(halfway.offM < 1)
    // ~87 m east of the line at the same latitude.
    val off = guide.locate(38.7246, -9.139)
    assertEquals(87.0, off.offM, 5.0)
  }

  @Test
  fun guideOnALoopDoesNotJumpToTheFinish() {
    // Out 500 m north and back the same way: the start and the finish are at the same place.
    val outAndBack = (0..45).map { 38.72 + it * 0.0001 to -9.14 } + (44 downTo 0).map { 38.72 + it * 0.0001 to -9.14 }
    val guide = RouteGuide.of(outAndBack)!!
    // Just after the start, the guide stays near the start rather than matching the finish.
    assertTrue(guide.locate(38.7202, -9.14).alongM < 50)
  }

  @Test
  fun needsTwoPoints() {
    assertNull(RouteGuide.of(listOf(38.72 to -9.14)))
    assertNotNull(RouteGuide.of(line.take(2)))
  }

  @Test
  fun parsesThePhonePayload() {
    val routes = RouteStore.parse(
      """{"version":1,"routes":[
        {"id":"7d8f1c1e-0000-4000-8000-000000000001","name":"Monsanto loop","typeKey":"running","polyline":"_p~iF~ps|U_ulLnnqC","distanceM":8420,"elevationGainM":186,"bestSec":2412,"attempts":7},
        {"id":"x","name":"No shape","typeKey":"running","polyline":"","distanceM":1,"elevationGainM":null,"bestSec":null,"attempts":0},
        {"id":"7d8f1c1e-0000-4000-8000-000000000002","name":"Ridge","typeKey":"hiking","polyline":"_p~iF~ps|U","distanceM":12900,"elevationGainM":null,"bestSec":null,"attempts":0}
      ]}""",
    )!!
    assertEquals(listOf("Monsanto loop", "Ridge"), routes.map { it.name })
    assertEquals(186.0, routes[0].elevationGainM!!, 0.0)
    assertNull(routes[1].bestSec)
    assertNull(RouteStore.parse("not json"))
  }

  @Test
  fun footSportsShareRoutes() {
    assertTrue(sameRouteFamily("running", "hiking"))
    assertTrue(sameRouteFamily("cycling", "cycling"))
    assertTrue(!sameRouteFamily("running", "cycling"))
  }
}
