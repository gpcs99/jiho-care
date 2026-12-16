package com.jihocare.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class DaycareDecisionTest {

    @Test
    fun firstBeaconTodayRecordsDropoff() {
        val state = CareBoardState(isAtDaycare = false, logs = emptyList())
        val decision = DaycareDecisionEngine.decide(
            state = state,
            eventKey = "2026-12-15_09:30",
            explicitType = null,
            todayKey = "2026-12-15",
            nowMs = 1_700_000_000_000L
        )
        assertEquals(DaycareDecision.Record(isDropoff = true), decision)
    }

    @Test
    fun duplicateEventKeyFromSecondFamilyPhoneIsSkipped() {
        val state = CareBoardState(
            isAtDaycare = true,
            lastIalimiEventKey = "2026-12-15_09:30",
            lastIalimiAt = 1_700_000_000_000L,
            logs = listOf(ActionLog(1L, "🎒 어린이집 등원 완료", "아이알리미", "오전 9:30", "2026-12-15"))
        )
        val decision = DaycareDecisionEngine.decide(
            state = state,
            eventKey = "2026-12-15_09:30",
            explicitType = null,
            todayKey = "2026-12-15",
            nowMs = 1_700_000_001_000L
        )
        assertTrue(decision is DaycareDecision.Skip)
    }

    @Test
    fun beaconBounceWithin20MinutesIsSkipped() {
        val baseMs = 1_700_000_000_000L
        val state = CareBoardState(
            isAtDaycare = true,
            lastIalimiEventKey = "2026-12-15_09:30",
            lastIalimiAt = baseMs,
            logs = listOf(ActionLog(1L, "🎒 어린이집 등원 완료", "아이알리미", "오전 9:30", "2026-12-15"))
        )
        val decision = DaycareDecisionEngine.decide(
            state = state,
            eventKey = "2026-12-15_09:33",
            explicitType = null,
            todayKey = "2026-12-15",
            nowMs = baseMs + 3 * 60_000L,
            debounceMinutes = 20
        )
        assertTrue(decision is DaycareDecision.Skip)
    }

    @Test
    fun secondBeaconLaterInAfternoonRecordsPickup() {
        val baseMs = 1_700_000_000_000L
        val state = CareBoardState(
            isAtDaycare = true,
            lastIalimiEventKey = "2026-12-15_09:30",
            lastIalimiAt = baseMs,
            logs = listOf(ActionLog(1L, "🎒 어린이집 등원 완료", "아이알리미", "오전 9:30", "2026-12-15"))
        )
        val decision = DaycareDecisionEngine.decide(
            state = state,
            eventKey = "2026-12-15_16:10",
            explicitType = null,
            todayKey = "2026-12-15",
            nowMs = baseMs + 6 * 3_600_000L,
            debounceMinutes = 20
        )
        assertEquals(DaycareDecision.Record(isDropoff = false), decision)
    }
}
