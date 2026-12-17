package com.jihocare.app

import com.jihocare.app.data.CareBoardState
import com.jihocare.app.data.MealLog
import com.jihocare.app.data.SleepState
import com.jihocare.app.sync.SmartReminderEvaluator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class SmartReminderEvaluatorTest {

    private val kst = TimeZone.getTimeZone("Asia/Seoul")

    private fun timeMs(year: Int, month: Int, day: Int, hour: Int, minute: Int): Long {
        return Calendar.getInstance(kst).apply {
            set(Calendar.YEAR, year)
            set(Calendar.MONTH, month - 1)
            set(Calendar.DAY_OF_MONTH, day)
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }

    @Test
    fun supplementReminderNotSentBefore18() {
        val state = CareBoardState(mealLogs = emptyList())
        val now = timeMs(2026, 12, 18, 17, 50)
        val decision = SmartReminderEvaluator.evaluate(
            state = state,
            nowMs = now,
            todayKey = "2026-12-18",
            hourOfDay = 17,
            lastSupplementReminderDateKey = "",
            lastSleepReminderStartTime = 0L,
            timeZone = kst
        )
        assertFalse(decision.sendSupplementReminder)
        assertFalse(decision.sendSleepReminder)
    }

    @Test
    fun supplementReminderSentBetween18And21WhenNotTaken() {
        val state = CareBoardState(mealLogs = emptyList())
        val now = timeMs(2026, 12, 18, 18, 30)
        val decision = SmartReminderEvaluator.evaluate(
            state = state,
            nowMs = now,
            todayKey = "2026-12-18",
            hourOfDay = 18,
            lastSupplementReminderDateKey = "2026-12-17",
            lastSleepReminderStartTime = 0L,
            timeZone = kst
        )
        assertTrue(decision.sendSupplementReminder)
    }

    @Test
    fun supplementReminderNotSentAfter21() {
        val state = CareBoardState(mealLogs = emptyList())
        val now = timeMs(2026, 12, 18, 22, 0)
        val decision = SmartReminderEvaluator.evaluate(
            state = state,
            nowMs = now,
            todayKey = "2026-12-18",
            hourOfDay = 22,
            lastSupplementReminderDateKey = "",
            lastSleepReminderStartTime = 0L,
            timeZone = kst
        )
        assertFalse(decision.sendSupplementReminder)
    }

    @Test
    fun supplementReminderNotDuplicatedSameDay() {
        val state = CareBoardState(mealLogs = emptyList())
        val now = timeMs(2026, 12, 18, 19, 0)
        val decision = SmartReminderEvaluator.evaluate(
            state = state,
            nowMs = now,
            todayKey = "2026-12-18",
            hourOfDay = 19,
            lastSupplementReminderDateKey = "2026-12-18",
            lastSleepReminderStartTime = 0L,
            timeZone = kst
        )
        assertFalse(decision.sendSupplementReminder)
    }

    @Test
    fun supplementReminderNotSentWhenAlreadyTakenToday() {
        val state = CareBoardState(
            mealLogs = listOf(
                MealLog(
                    id = 1L,
                    category = "영양제",
                    icon = "🌿",
                    note = "유산균",
                    timeStr = "오전 9:00",
                    dateKey = "2026-12-18",
                    who = "엄마"
                )
            )
        )
        val now = timeMs(2026, 12, 18, 19, 30)
        val decision = SmartReminderEvaluator.evaluate(
            state = state,
            nowMs = now,
            todayKey = "2026-12-18",
            hourOfDay = 19,
            lastSupplementReminderDateKey = "",
            lastSleepReminderStartTime = 0L,
            timeZone = kst
        )
        assertFalse(decision.sendSupplementReminder)
    }

    @Test
    fun napUnder4HoursDoesNotTriggerSleepReminder() {
        val startMs = timeMs(2026, 12, 18, 13, 0)
        val nowMs = startMs + (3 * 60 + 50) * 60_000L // 3h 50m
        val state = CareBoardState(
            sleepState = SleepState(isSleeping = true, startTime = startMs, startStr = "오후 1:00")
        )
        val decision = SmartReminderEvaluator.evaluate(
            state = state,
            nowMs = nowMs,
            todayKey = "2026-12-18",
            hourOfDay = 16,
            lastSupplementReminderDateKey = "",
            lastSleepReminderStartTime = 0L,
            timeZone = kst
        )
        assertFalse(decision.sendSleepReminder)
        assertEquals((3 * 60 + 50) * 60_000L, decision.sleepElapsedMs)
    }

    @Test
    fun napOver4HoursTriggersSleepReminderAndPreventsDuplicate() {
        val startMs = timeMs(2026, 12, 18, 13, 0)
        val nowMs = startMs + (4 * 60 + 5) * 60_000L // 4h 5m
        val state = CareBoardState(
            sleepState = SleepState(isSleeping = true, startTime = startMs, startStr = "오후 1:00")
        )
        val firstDecision = SmartReminderEvaluator.evaluate(
            state = state,
            nowMs = nowMs,
            todayKey = "2026-12-18",
            hourOfDay = 17,
            lastSupplementReminderDateKey = "",
            lastSleepReminderStartTime = 0L,
            timeZone = kst
        )
        assertTrue(firstDecision.sendSleepReminder)
        assertEquals((4 * 60 + 5) * 60_000L, firstDecision.sleepElapsedMs)

        val duplicateDecision = SmartReminderEvaluator.evaluate(
            state = state,
            nowMs = nowMs + 15 * 60_000L,
            todayKey = "2026-12-18",
            hourOfDay = 17,
            lastSupplementReminderDateKey = "",
            lastSleepReminderStartTime = startMs,
            timeZone = kst
        )
        assertFalse(duplicateDecision.sendSleepReminder)
    }

    @Test
    fun nightSleep8HoursDoesNotTriggerBut14Hours10MinutesTriggers() {
        val startMs = timeMs(2026, 12, 17, 21, 0)
        val state = CareBoardState(
            sleepState = SleepState(isSleeping = true, startTime = startMs, startStr = "오후 9:00")
        )

        val after8h = SmartReminderEvaluator.evaluate(
            state = state,
            nowMs = startMs + 8 * 60 * 60_000L,
            todayKey = "2026-12-18",
            hourOfDay = 5,
            lastSupplementReminderDateKey = "",
            lastSleepReminderStartTime = 0L,
            timeZone = kst
        )
        assertFalse(after8h.sendSleepReminder)

        val after14h10m = SmartReminderEvaluator.evaluate(
            state = state,
            nowMs = startMs + (14 * 60 + 10) * 60_000L,
            todayKey = "2026-12-18",
            hourOfDay = 11,
            lastSupplementReminderDateKey = "",
            lastSleepReminderStartTime = 0L,
            timeZone = kst
        )
        assertTrue(after14h10m.sendSleepReminder)
        assertEquals((14 * 60 + 10) * 60_000L, after14h10m.sleepElapsedMs)
    }
}
