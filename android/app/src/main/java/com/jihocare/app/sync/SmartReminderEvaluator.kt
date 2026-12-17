package com.jihocare.app.sync

import com.jihocare.app.data.CareBoardState
import com.jihocare.app.data.CareSummaryCalculator
import java.util.Calendar
import java.util.TimeZone

data class ReminderDecision(
    val sendSupplementReminder: Boolean,
    val sendSleepReminder: Boolean,
    val sleepElapsedMs: Long
)

object SmartReminderEvaluator {

    const val SUPPLEMENT_START_HOUR = 18
    const val SUPPLEMENT_END_HOUR = 21
    const val DAYTIME_SLEEP_START_HOUR = 6
    const val DAYTIME_SLEEP_END_HOUR = 18
    const val NAP_THRESHOLD_MS = 4 * 60 * 60_000L
    const val NIGHT_SLEEP_THRESHOLD_MS = 14 * 60 * 60_000L

    fun evaluate(
        state: CareBoardState,
        nowMs: Long,
        todayKey: String,
        hourOfDay: Int,
        lastSupplementReminderDateKey: String,
        lastSleepReminderStartTime: Long,
        timeZone: TimeZone = TimeZone.getDefault()
    ): ReminderDecision {
        val summary = CareSummaryCalculator.summarize(state, todayKey)

        val sendSupplement =
            hourOfDay in SUPPLEMENT_START_HOUR..SUPPLEMENT_END_HOUR &&
                !summary.supplementDone &&
                lastSupplementReminderDateKey != todayKey

        val sleepStart = state.sleepState.startTime
        val sleepElapsedMs: Long
        val sendSleep: Boolean
        if (state.sleepState.isSleeping && sleepStart != null && sleepStart > 0L) {
            sleepElapsedMs = (nowMs - sleepStart).coerceAtLeast(0L)
            sendSleep = if (lastSleepReminderStartTime != sleepStart) {
                val startCal = Calendar.getInstance(timeZone).apply { timeInMillis = sleepStart }
                val startHour = startCal.get(Calendar.HOUR_OF_DAY)
                val thresholdMs = if (startHour in DAYTIME_SLEEP_START_HOUR..DAYTIME_SLEEP_END_HOUR) {
                    NAP_THRESHOLD_MS
                } else {
                    NIGHT_SLEEP_THRESHOLD_MS
                }
                sleepElapsedMs >= thresholdMs
            } else {
                false
            }
        } else {
            sleepElapsedMs = 0L
            sendSleep = false
        }

        return ReminderDecision(
            sendSupplementReminder = sendSupplement,
            sendSleepReminder = sendSleep,
            sleepElapsedMs = sleepElapsedMs
        )
    }
}
