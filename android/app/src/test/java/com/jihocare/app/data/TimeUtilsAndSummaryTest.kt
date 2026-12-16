package com.jihocare.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TimeUtilsAndSummaryTest {

    @Test
    fun formatsKoreanTimeIdenticallyToWebUtils() {
        assertEquals("오전 12:05", TimeUtils.formatTime24ToKo(0, 5))
        assertEquals("오전 9:30", TimeUtils.formatTime24ToKo(9, 30))
        assertEquals("오후 12:00", TimeUtils.formatTime24ToKo(12, 0))
        assertEquals("오후 4:10", TimeUtils.formatTime24ToKo(16, 10))
    }

    @Test
    fun convertsKoreanTimeToCompact24Hour() {
        assertEquals("00:05", TimeUtils.toCompact24Hour("오전 12:05"))
        assertEquals("09:30", TimeUtils.toCompact24Hour("오전 9:30"))
        assertEquals("12:00", TimeUtils.toCompact24Hour("오후 12:00"))
        assertEquals("16:10", TimeUtils.toCompact24Hour("오후 4:10"))
    }

    @Test
    fun formatsDurationIdenticallyToWebUtils() {
        assertEquals("1분 미만", TimeUtils.formatDuration(30_000L))
        assertEquals("45분", TimeUtils.formatDuration(45 * 60_000L))
        assertEquals("1시간", TimeUtils.formatDuration(60 * 60_000L))
        assertEquals("1시간 20분", TimeUtils.formatDuration(80 * 60_000L))
    }

    @Test
    fun summarizesTodayMealsMilkSnackSupplementAndSleep() {
        val today = "2026-12-16"
        val state = CareBoardState(
            sleepState = SleepState(isSleeping = false),
            sleepLogs = listOf(
                SleepLog(id = 1, durationMs = 80 * 60_000L, endStr = "오후 2:30", dateKey = today),
                SleepLog(id = 2, durationMs = 60 * 60_000L, endStr = "오후 3:00", dateKey = "2026-12-15")
            ),
            mealLogs = listOf(
                MealLog(id = 10, category = "식사", icon = "🍚", timeStr = "오후 12:10", dateKey = today),
                MealLog(id = 11, category = "우유", icon = "🍼", timeStr = "오전 10:30", dateKey = today),
                MealLog(id = 12, category = "간식·기타", icon = "🍪", timeStr = "오후 3:20", dateKey = today),
                MealLog(id = 13, category = "영양제", icon = "🌿", timeStr = "오후 7:30", dateKey = today),
                MealLog(id = 14, category = "식사", icon = "🍚", timeStr = "오전 8:00", dateKey = "2026-12-15")
            ),
            logs = listOf(
                ActionLog(id = 20, text = "🎒 어린이집 등원 완료", who = "아이알리미", time = "오전 9:30", dateKey = today)
            )
        )

        val summary = CareSummaryCalculator.summarize(state, today)

        assertTrue(summary.isAtDaycare)
        assertFalse(summary.hasReturnedHomeToday)
        assertEquals(1, summary.mealCount)
        assertEquals("오후 12:10", summary.lastMealTimeStr)
        assertEquals(1, summary.milkCount)
        assertEquals("오전 10:30", summary.lastMilkTimeStr)
        assertEquals(1, summary.snackCount)
        assertEquals("오후 3:20", summary.lastSnackTimeStr)
        assertTrue(summary.supplementDone)
        assertEquals("오후 7:30", summary.lastSupplementTimeStr)
        assertEquals(80 * 60_000L, summary.totalSleepMs)
        assertEquals("오후 2:30", summary.lastWakeStr)
        assertEquals(
            "🍚 1회 · 🍼 1회 · 🍪 1회 · 💤 1시간 20분",
            CareSummaryCalculator.formatTodaySummaryLine(summary)
        )
    }

    @Test
    fun formatsEmptyTodaySummaryLineInMealMilkSnackSleepOrder() {
        val emptySummary = CareSummaryCalculator.summarize(CareBoardState(), "2026-12-16")
        assertEquals(
            "🍚 0회 · 🍼 0회 · 🍪 0회 · 💤 0분",
            CareSummaryCalculator.formatTodaySummaryLine(emptySummary)
        )
    }
}
