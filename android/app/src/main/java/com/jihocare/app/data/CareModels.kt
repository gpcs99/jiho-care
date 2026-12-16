package com.jihocare.app.data

data class SleepState(
    val isSleeping: Boolean = false,
    val startTime: Long? = null,
    val startStr: String = ""
)

data class SleepLog(
    val id: Long = 0L,
    val startTime: Long = 0L,
    val endTime: Long = 0L,
    val startStr: String = "",
    val endStr: String = "",
    val durationMs: Long = 0L,
    val durationStr: String = "",
    val dateKey: String = "",
    val who: String = ""
)

data class MealLog(
    val id: Long = 0L,
    val category: String = "",
    val icon: String = "",
    val note: String = "",
    val timeStr: String = "",
    val dateKey: String = "",
    val who: String = ""
)

data class ActionLog(
    val id: Long = 0L,
    val text: String = "",
    val who: String = "",
    val time: String = "",
    val dateKey: String = ""
)

data class CareEvent(
    val id: Long = 0L,
    val type: String = "",
    val title: String = "",
    val body: String = "",
    val who: String = "",
    val dateKey: String = ""
)

data class CareBoardState(
    val isAtDaycare: Boolean = false,
    val isOuting: Boolean = false,
    val outingMemo: String = "",
    val currentStatus: String = "아직 오늘 기록이 없어요",
    val currentStatusSub: String = "",
    val sleepState: SleepState = SleepState(),
    val sleepLogs: List<SleepLog> = emptyList(),
    val mealLogs: List<MealLog> = emptyList(),
    val logs: List<ActionLog> = emptyList(),
    val lastEvent: CareEvent? = null,
    val lastIalimiEventKey: String = "",
    val lastIalimiAt: Long = 0L
)

data class TodaySummary(
    val dateKey: String,
    val isSleeping: Boolean,
    val sleepStartTime: Long?,
    val sleepStartStr: String,
    val lastWakeStr: String?,
    val totalSleepMs: Long,
    val isOuting: Boolean,
    val outingMemo: String,
    val isAtDaycare: Boolean,
    val latestDaycareTimeStr: String?,
    val hasReturnedHomeToday: Boolean,
    val mealCount: Int,
    val lastMealTimeStr: String?,
    val milkCount: Int,
    val lastMilkTimeStr: String?,
    val snackCount: Int,
    val lastSnackTimeStr: String?,
    val supplementDone: Boolean,
    val lastSupplementTimeStr: String?,
    val latestActionTimeStr: String?
)

object CareSummaryCalculator {

    fun summarize(state: CareBoardState, todayKey: String = TimeUtils.getTodayKey()): TodaySummary {
        val todayLogs = state.logs.filter { it.dateKey == todayKey }
        val todaySleepLogs = state.sleepLogs.filter { it.dateKey == todayKey }
        val todayMeals = state.mealLogs.filter { it.dateKey == todayKey }

        val latestDaycareLog = todayLogs.firstOrNull {
            it.text.contains("등원") || it.text.contains("하원")
        }
        val isAtDaycareToday = if (latestDaycareLog != null) {
            latestDaycareLog.text.contains("등원")
        } else {
            false
        }
        val hasReturnedHomeToday = latestDaycareLog != null && latestDaycareLog.text.contains("하원")

        val latestOutingLog = todayLogs.firstOrNull {
            it.text.contains("외출") || it.text.contains("집 도착")
        }
        val isOutingToday = latestOutingLog != null && latestOutingLog.text.contains("외출 중")

        val mealItems = todayMeals.filter { it.category == "식사" }
        val milkItems = todayMeals.filter { it.category == "우유" }
        val snackItems = todayMeals.filter { it.category == "간식·기타" || it.category == "간식" }
        val supplementItems = todayMeals.filter { it.category == "영양제" }

        val totalSleepMs = todaySleepLogs.sumOf { it.durationMs.coerceAtLeast(0L) }

        return TodaySummary(
            dateKey = todayKey,
            isSleeping = state.sleepState.isSleeping,
            sleepStartTime = state.sleepState.startTime,
            sleepStartStr = state.sleepState.startStr,
            lastWakeStr = todaySleepLogs.firstOrNull()?.endStr,
            totalSleepMs = totalSleepMs,
            isOuting = isOutingToday,
            outingMemo = if (isOutingToday) state.outingMemo else "",
            isAtDaycare = isAtDaycareToday,
            latestDaycareTimeStr = latestDaycareLog?.time,
            hasReturnedHomeToday = hasReturnedHomeToday,
            mealCount = mealItems.size,
            lastMealTimeStr = mealItems.firstOrNull()?.timeStr,
            milkCount = milkItems.size,
            lastMilkTimeStr = milkItems.firstOrNull()?.timeStr,
            snackCount = snackItems.size,
            lastSnackTimeStr = snackItems.firstOrNull()?.timeStr,
            supplementDone = supplementItems.isNotEmpty(),
            lastSupplementTimeStr = supplementItems.firstOrNull()?.timeStr,
            latestActionTimeStr = todayLogs.firstOrNull()?.time
        )
    }

    fun formatTodaySummaryLine(summary: TodaySummary): String {
        val sleepDurText = TimeUtils.formatDurationCompact(summary.totalSleepMs)
        return "🍚 ${summary.mealCount}회 · 🍼 ${summary.milkCount}회 · 🍪 ${summary.snackCount}회 · 💤 $sleepDurText"
    }
}

sealed class DaycareDecision {
    data class Record(val isDropoff: Boolean) : DaycareDecision()
    data class Skip(val reason: String) : DaycareDecision()
}

object DaycareDecisionEngine {
    /**
     * Decides whether an i-alimi beacon recognition should record drop-off, pick-up, or be skipped.
     * Prevents multi-device duplicates (same eventKey) and beacon bounce duplicates (within debounceMinutes).
     */
    fun decide(
        state: CareBoardState,
        eventKey: String,
        explicitType: String?, // "dropoff", "pickup", or null
        todayKey: String,
        nowMs: Long,
        debounceMinutes: Int = 20
    ): DaycareDecision {
        if (eventKey.isNotBlank() && state.lastIalimiEventKey == eventKey) {
            return DaycareDecision.Skip("이미 다른 기기에서 같은 알림($eventKey)을 기록함")
        }

        if (debounceMinutes > 0) {
            val debounceMs = debounceMinutes * 60_000L
            if (state.lastIalimiAt > 0L && (nowMs - state.lastIalimiAt) in 0 until debounceMs) {
                return DaycareDecision.Skip("직전 자동 기록 후 ${debounceMinutes}분 이내 중복 인식 무시")
            }
        }

        val todayLogs = state.logs.filter { it.dateKey == todayKey }
        val latestDaycareToday = todayLogs.firstOrNull {
            it.text.contains("등원") || it.text.contains("하원")
        }
        val currentlyAtDaycareToday = latestDaycareToday?.text?.contains("등원") == true

        val nextIsDropoff = when (explicitType) {
            "dropoff" -> {
                if (currentlyAtDaycareToday) return DaycareDecision.Skip("이미 등원 상태임")
                true
            }
            "pickup" -> {
                if (!currentlyAtDaycareToday) return DaycareDecision.Skip("이미 하원 상태임")
                false
            }
            else -> !currentlyAtDaycareToday
        }

        return DaycareDecision.Record(isDropoff = nextIsDropoff)
    }
}
