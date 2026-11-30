package com.ascensis.wear

import org.junit.Assert.assertEquals
import org.junit.Test

class RecentSportsTest {
  private val all = WearSport.all

  @Test
  fun recentSportsComeFirstNewestFirst() {
    val ordered = RecentSports.ordered(all, listOf("padel", "bjj"))
    assertEquals(listOf("padel", "bjj"), ordered.take(2).map { it.typeKey })
    assertEquals(all.size, ordered.size)
    assertEquals(all.toSet(), ordered.toSet())
  }

  @Test
  fun unknownKeysAreSkipped() {
    // A sport the watch cannot record (logged on the phone) is left out, not crashed on.
    assertEquals(listOf("cycling"), RecentSports.ordered(all, listOf("seated_strength", "cycling")).take(1).map { it.typeKey })
  }

  @Test
  fun noHistoryKeepsTheUsualOrder() {
    assertEquals(all, RecentSports.ordered(all, emptyList()))
  }
}
