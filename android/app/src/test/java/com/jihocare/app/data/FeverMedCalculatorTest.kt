package com.jihocare.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FeverMedCalculatorTest {

    private val baseNowMs = 1_766_200_000_000L
    private val minuteMs = 60_000L
    private val hourMs = 60 * minuteMs

    @Test
    fun noRecentLogsAllowsBothGroupsImmediately() {
        val status = FeverMedCalculator.compute(emptyList(), baseNowMs)
        assertFalse(status.hasRecentLogs)

        assertTrue(status.acetaminophen.canTakeNow)
        assertFalse(status.acetaminophen.isCrossDosingAvailable)
        assertEquals(0L, status.acetaminophen.remainingMs)
        assertNull(status.acetaminophen.lastTimeMs)
        assertEquals("✅ 지금 복용 가능", status.acetaminophen.badgeText)

        assertTrue(status.ibuprofen.canTakeNow)
        assertFalse(status.ibuprofen.isCrossDosingAvailable)
        assertEquals(0L, status.ibuprofen.remainingMs)
        assertNull(status.ibuprofen.lastTimeMs)
        assertEquals("✅ 지금 복용 가능", status.ibuprofen.badgeText)
    }

    @Test
    fun acetaminophenOneHourAgoBlocksBothGroups() {
        val logs = listOf(
            HealthLog(
                id = 1L,
                type = "fever_med",
                medGroup = FeverMedCalculator.GROUP_ACETAMINOPHEN,
                medName = FeverMedCalculator.NAME_ACETAMINOPHEN,
                timeMs = baseNowMs - 1 * hourMs,
                dateKey = "2026-12-20"
            )
        )

        val status = FeverMedCalculator.compute(logs, baseNowMs)
        assertTrue(status.hasRecentLogs)

        assertFalse(status.acetaminophen.canTakeNow)
        assertEquals(3 * hourMs, status.acetaminophen.remainingMs)
        assertEquals("⏳ 3시간 후 가능", status.acetaminophen.badgeText)

        assertFalse(status.ibuprofen.canTakeNow)
        assertEquals(1 * hourMs, status.ibuprofen.remainingMs)
        assertEquals("⏳ 1시간 후 가능", status.ibuprofen.badgeText)
    }

    @Test
    fun acetaminophenOverTwoHoursAgoAllowsIbuprofenCrossDosing() {
        val logs = listOf(
            HealthLog(
                id = 2L,
                type = "fever_med",
                medGroup = FeverMedCalculator.GROUP_ACETAMINOPHEN,
                medName = FeverMedCalculator.NAME_ACETAMINOPHEN,
                timeMs = baseNowMs - (2 * hourMs + 10 * minuteMs),
                dateKey = "2026-12-20"
            )
        )

        val status = FeverMedCalculator.compute(logs, baseNowMs)
        assertFalse(status.acetaminophen.canTakeNow)
        assertEquals(1 * hourMs + 50 * minuteMs, status.acetaminophen.remainingMs)
        assertEquals("⏳ 1시간 50분 후 가능", status.acetaminophen.badgeText)

        assertTrue(status.ibuprofen.canTakeNow)
        assertTrue(status.ibuprofen.isCrossDosingAvailable)
        assertEquals("✅ 지금 교차복용 가능", status.ibuprofen.badgeText)
    }

    @Test
    fun ibuprofenFiveHoursAgoBlocksIbuprofenAndAllowsAcetaCrossDosing() {
        val logs = listOf(
            HealthLog(
                id = 3L,
                type = "fever_med",
                medGroup = FeverMedCalculator.GROUP_IBUPROFEN,
                medName = FeverMedCalculator.NAME_IBUPROFEN,
                timeMs = baseNowMs - 5 * hourMs,
                dateKey = "2026-12-20"
            )
        )

        val status = FeverMedCalculator.compute(logs, baseNowMs)
        assertFalse(status.ibuprofen.canTakeNow)
        assertEquals(1 * hourMs, status.ibuprofen.remainingMs)
        assertEquals("⏳ 1시간 후 가능", status.ibuprofen.badgeText)

        assertTrue(status.acetaminophen.canTakeNow)
        assertTrue(status.acetaminophen.isCrossDosingAvailable)
        assertEquals("✅ 지금 교차복용 가능", status.acetaminophen.badgeText)
    }

    @Test
    fun ignoresLogsOlderThan24HoursAndEnforcesFutureTolerance() {
        val logs = listOf(
            // Older than 24h -> ignored
            HealthLog(
                id = 10L,
                type = "fever_med",
                medGroup = FeverMedCalculator.GROUP_ACETAMINOPHEN,
                timeMs = baseNowMs - (24 * hourMs + 1 * minuteMs)
            ),
            // 5 minutes in the future -> ignored
            HealthLog(
                id = 11L,
                type = "fever_med",
                medGroup = FeverMedCalculator.GROUP_ACETAMINOPHEN,
                timeMs = baseNowMs + 5 * minuteMs
            ),
            // 30 seconds in the future -> allowed within -60s skew window
            HealthLog(
                id = 12L,
                type = "fever_med",
                medGroup = FeverMedCalculator.GROUP_IBUPROFEN,
                timeMs = baseNowMs + 30_000L
            )
        )

        val status = FeverMedCalculator.compute(logs, baseNowMs)
        assertTrue(status.hasRecentLogs)
        assertNull(status.acetaminophen.lastTimeMs)
        assertFalse(status.acetaminophen.canTakeNow) // cross-dose blocked by ibuprofen +30s
        assertTrue(status.ibuprofen.lastTimeMs != null)
        assertFalse(status.ibuprofen.canTakeNow)
        assertEquals(6 * hourMs + 30_000L, status.ibuprofen.remainingMs)
    }
}
