package com.jihocare.app.data

import org.json.JSONArray
import org.json.JSONObject

data class PendingCareWrite(
    val clientEventId: Long,
    val actionType: String,
    val primaryValue: String = "",
    val icon: String = "",
    val note: String = "",
    val dose: String = "",
    val timeMs: Long,
    val timeStr: String,
    val dateKey: String,
    val who: String,
    val createdAtMs: Long = timeMs
)

object PendingWriteQueue {
    const val TYPE_MEAL = "MEAL"
    const val TYPE_BOWEL = "BOWEL"
    const val TYPE_CONDITION = "CONDITION"
    const val TYPE_FEVER_MED = "FEVER_MED"
    const val TYPE_SLEEP_START = "SLEEP_START"
    const val TYPE_SLEEP_END = "SLEEP_END"

    const val MAX_PENDING_WRITES = 30
    const val PENDING_WRITE_TTL_MS = 24 * 60 * 60_000L
    private const val MAX_LOGS = 300

    fun pruneAndCap(
        writes: List<PendingCareWrite>,
        nowMs: Long = System.currentTimeMillis(),
        maxSize: Int = MAX_PENDING_WRITES,
        ttlMs: Long = PENDING_WRITE_TTL_MS
    ): List<PendingCareWrite> {
        val seenIds = mutableSetOf<Long>()
        val fresh = writes.filter { item ->
            val isNotExpired = (nowMs - item.createdAtMs) <= ttlMs
            isNotExpired && seenIds.add(item.clientEventId)
        }
        return if (fresh.size > maxSize) {
            fresh.takeLast(maxSize)
        } else {
            fresh
        }
    }

    fun enqueue(
        existing: List<PendingCareWrite>,
        newWrite: PendingCareWrite,
        nowMs: Long = System.currentTimeMillis(),
        maxSize: Int = MAX_PENDING_WRITES,
        ttlMs: Long = PENDING_WRITE_TTL_MS
    ): List<PendingCareWrite> {
        val pruned = pruneAndCap(existing, nowMs, maxSize, ttlMs)
        if (pruned.any { it.clientEventId == newWrite.clientEventId }) {
            return pruned
        }
        return pruneAndCap(pruned + newWrite, nowMs, maxSize, ttlMs)
    }

    fun removeByEventId(
        writes: List<PendingCareWrite>,
        eventId: Long
    ): List<PendingCareWrite> {
        if (eventId <= 0L) return writes
        return writes.filterNot { it.clientEventId == eventId }
    }

    fun removeByEventIds(
        writes: List<PendingCareWrite>,
        eventIds: Set<Long>
    ): List<PendingCareWrite> {
        if (eventIds.isEmpty()) return writes
        return writes.filterNot { it.clientEventId in eventIds }
    }

    fun toJson(writes: List<PendingCareWrite>): String {
        val arr = JSONArray()
        for (item in writes) {
            arr.put(JSONObject().apply {
                put("clientEventId", item.clientEventId)
                put("actionType", item.actionType)
                put("primaryValue", item.primaryValue)
                put("icon", item.icon)
                put("note", item.note)
                put("dose", item.dose)
                put("timeMs", item.timeMs)
                put("timeStr", item.timeStr)
                put("dateKey", item.dateKey)
                put("who", item.who)
                put("createdAtMs", item.createdAtMs)
            })
        }
        return arr.toString()
    }

    fun fromJson(raw: String?): List<PendingCareWrite> {
        if (raw.isNullOrBlank()) return emptyList()
        return try {
            val arr = JSONArray(raw)
            val result = mutableListOf<PendingCareWrite>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val eventId = obj.optLong("clientEventId", 0L)
                val actionType = obj.optString("actionType", "")
                if (eventId == 0L || actionType.isBlank()) continue
                val timeMs = obj.optLong("timeMs", eventId)
                result.add(
                    PendingCareWrite(
                        clientEventId = eventId,
                        actionType = actionType,
                        primaryValue = obj.optString("primaryValue", ""),
                        icon = obj.optString("icon", ""),
                        note = obj.optString("note", ""),
                        dose = obj.optString("dose", ""),
                        timeMs = timeMs,
                        timeStr = obj.optString("timeStr", ""),
                        dateKey = obj.optString("dateKey", ""),
                        who = obj.optString("who", ""),
                        createdAtMs = obj.optLong("createdAtMs", timeMs)
                    )
                )
            }
            result
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun applyOptimistically(
        baseState: CareBoardState,
        writes: List<PendingCareWrite>
    ): CareBoardState {
        if (writes.isEmpty()) return baseState
        var state = baseState
        for (write in writes) {
            state = when (write.actionType) {
                TYPE_MEAL -> {
                    if (state.mealLogs.any { it.id == write.clientEventId }) {
                        state
                    } else {
                        val entry = MealLog(
                            id = write.clientEventId,
                            category = write.primaryValue,
                            icon = write.icon,
                            note = write.note,
                            timeStr = write.timeStr,
                            dateKey = write.dateKey,
                            who = write.who
                        )
                        state.copy(mealLogs = (listOf(entry) + state.mealLogs).take(MAX_LOGS))
                    }
                }
                TYPE_BOWEL -> {
                    if (state.healthLogs.any { it.id == write.clientEventId }) {
                        state
                    } else {
                        val entry = HealthLog(
                            id = write.clientEventId,
                            type = "bowel",
                            subtype = write.primaryValue,
                            icon = write.icon,
                            note = write.note,
                            timeMs = write.timeMs,
                            timeStr = write.timeStr,
                            dateKey = write.dateKey,
                            who = write.who
                        )
                        state.copy(healthLogs = (listOf(entry) + state.healthLogs).take(MAX_LOGS))
                    }
                }
                TYPE_CONDITION -> {
                    if (state.healthLogs.any { it.id == write.clientEventId }) {
                        state
                    } else {
                        val entry = HealthLog(
                            id = write.clientEventId,
                            type = "condition",
                            tag = write.primaryValue,
                            icon = write.icon,
                            note = write.note,
                            timeMs = write.timeMs,
                            timeStr = write.timeStr,
                            dateKey = write.dateKey,
                            who = write.who
                        )
                        state.copy(healthLogs = (listOf(entry) + state.healthLogs).take(MAX_LOGS))
                    }
                }
                TYPE_FEVER_MED -> {
                    if (state.healthLogs.any { it.id == write.clientEventId }) {
                        state
                    } else {
                        val entry = HealthLog(
                            id = write.clientEventId,
                            type = "fever_med",
                            medGroup = write.primaryValue,
                            medName = FeverMedCalculator.medNameFor(write.primaryValue),
                            dose = write.dose,
                            note = write.note,
                            timeMs = write.timeMs,
                            timeStr = write.timeStr,
                            dateKey = write.dateKey,
                            who = write.who
                        )
                        state.copy(healthLogs = (listOf(entry) + state.healthLogs).take(MAX_LOGS))
                    }
                }
                TYPE_SLEEP_START -> {
                    if (state.sleepState.isSleeping ||
                        state.sleepLogs.any { it.startTime == write.clientEventId }
                    ) {
                        state
                    } else {
                        state.copy(
                            sleepState = SleepState(
                                isSleeping = true,
                                startTime = write.timeMs,
                                startStr = write.timeStr
                            )
                        )
                    }
                }
                TYPE_SLEEP_END -> {
                    if (!state.sleepState.isSleeping ||
                        state.sleepLogs.any { it.id == write.clientEventId }
                    ) {
                        state
                    } else {
                        val startMs = state.sleepState.startTime ?: write.timeMs
                        val startStr = state.sleepState.startStr.ifBlank { write.timeStr }
                        val durationMs = (write.timeMs - startMs).coerceAtLeast(0L)
                        val log = SleepLog(
                            id = write.clientEventId,
                            startTime = startMs,
                            endTime = write.timeMs,
                            startStr = startStr,
                            endStr = write.timeStr,
                            durationMs = durationMs,
                            durationStr = TimeUtils.formatDuration(durationMs),
                            dateKey = write.dateKey,
                            who = write.who
                        )
                        state.copy(
                            sleepState = SleepState(isSleeping = false, startTime = null, startStr = ""),
                            sleepLogs = (listOf(log) + state.sleepLogs).take(MAX_LOGS)
                        )
                    }
                }
                else -> state
            }
        }
        return state
    }
}
