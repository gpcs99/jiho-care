package com.jihocare.app.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

class CarePrefs(context: Context) {

    private val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    var myRole: String
        get() = prefs.getString(KEY_ROLE, "아빠") ?: "아빠"
        set(value) = prefs.edit().putString(KEY_ROLE, value).apply()

    var webUrl: String
        get() = prefs.getString(KEY_WEB_URL, "") ?: ""
        set(value) = prefs.edit().putString(KEY_WEB_URL, value.trim()).apply()

    var ialimiEnabled: Boolean
        get() = prefs.getBoolean(KEY_IALIMI_ENABLED, true)
        set(value) = prefs.edit().putBoolean(KEY_IALIMI_ENABLED, value).apply()

    var childName: String
        get() = prefs.getString(KEY_CHILD_NAME, "박지호") ?: "박지호"
        set(value) = prefs.edit().putString(KEY_CHILD_NAME, value.trim().ifBlank { "박지호" }).apply()

    var debounceMinutes: Int
        get() = prefs.getInt(KEY_DEBOUNCE_MIN, 20)
        set(value) = prefs.edit().putInt(KEY_DEBOUNCE_MIN, value.coerceIn(1, 120)).apply()

    var familyNotificationsEnabled: Boolean
        get() = prefs.getBoolean(KEY_FAMILY_NOTI_ENABLED, true)
        set(value) = prefs.edit().putBoolean(KEY_FAMILY_NOTI_ENABLED, value).apply()

    var smartRemindersEnabled: Boolean
        get() = prefs.getBoolean(KEY_SMART_REMINDERS_ENABLED, true)
        set(value) = prefs.edit().putBoolean(KEY_SMART_REMINDERS_ENABLED, value).apply()

    var lastSupplementReminderDateKey: String
        get() = prefs.getString(KEY_LAST_SUPPLEMENT_REMINDER_DATE_KEY, "") ?: ""
        set(value) = prefs.edit().putString(KEY_LAST_SUPPLEMENT_REMINDER_DATE_KEY, value).apply()

    var lastSleepReminderStartTime: Long
        get() = prefs.getLong(KEY_LAST_SLEEP_REMINDER_START_TIME, 0L)
        set(value) = prefs.edit().putLong(KEY_LAST_SLEEP_REMINDER_START_TIME, value).apply()

    var lastNotifiedEventId: Long
        get() = prefs.getLong(KEY_LAST_NOTIFIED_EVENT_ID, 0L)
        set(value) = prefs.edit().putLong(KEY_LAST_NOTIFIED_EVENT_ID, value).apply()

    var skippedUpdateVersionCode: Int
        get() = prefs.getInt(KEY_SKIPPED_UPDATE_VERSION_CODE, 0)
        set(value) = prefs.edit().putInt(KEY_SKIPPED_UPDATE_VERSION_CODE, value).apply()

    var cachedGeminiApiKey: String
        get() = prefs.getString(KEY_CACHED_GEMINI_API_KEY, "") ?: ""
        set(value) = prefs.edit().putString(KEY_CACHED_GEMINI_API_KEY, value.trim()).apply()

    fun isWidgetActionDebounced(actionKey: String, windowMs: Long = 4_000L): Boolean {
        val lastKey = prefs.getString(KEY_LAST_WIDGET_ACTION, "")
        val lastAt = prefs.getLong(KEY_LAST_WIDGET_ACTION_AT, 0L)
        val now = System.currentTimeMillis()
        if (lastKey == actionKey && (now - lastAt) in 0 until windowMs) {
            return true
        }
        prefs.edit()
            .putString(KEY_LAST_WIDGET_ACTION, actionKey)
            .putLong(KEY_LAST_WIDGET_ACTION_AT, now)
            .apply()
        return false
    }

    fun clearWidgetActionDebounce() {
        prefs.edit()
            .remove(KEY_LAST_WIDGET_ACTION)
            .remove(KEY_LAST_WIDGET_ACTION_AT)
            .apply()
    }

    fun saveCachedState(state: CareBoardState) {
        val json = JSONObject().apply {
            put("isAtDaycare", state.isAtDaycare)
            put("isOuting", state.isOuting)
            put("outingMemo", state.outingMemo)
            put("currentStatus", state.currentStatus)
            put("currentStatusSub", state.currentStatusSub)
            put("sleepState", JSONObject().apply {
                put("isSleeping", state.sleepState.isSleeping)
                put("startTime", state.sleepState.startTime ?: JSONObject.NULL)
                put("startStr", state.sleepState.startStr)
            })
            val nowMs = System.currentTimeMillis()
            val todayKey = TimeUtils.getTodayKey(nowMs)
            put("sleepLogs", JSONArray().apply {
                state.sleepLogs.filter { it.dateKey == todayKey }.take(20).forEach { log ->
                    put(JSONObject().apply {
                        put("id", log.id)
                        put("startTime", log.startTime)
                        put("endTime", log.endTime)
                        put("startStr", log.startStr)
                        put("endStr", log.endStr)
                        put("durationMs", log.durationMs)
                        put("durationStr", log.durationStr)
                        put("dateKey", log.dateKey)
                        put("who", log.who)
                    })
                }
            })
            put("mealLogs", JSONArray().apply {
                state.mealLogs.filter { it.dateKey == todayKey }.take(30).forEach { log ->
                    put(JSONObject().apply {
                        put("id", log.id)
                        put("category", log.category)
                        put("icon", log.icon)
                        put("note", log.note)
                        put("timeStr", log.timeStr)
                        put("dateKey", log.dateKey)
                        put("who", log.who)
                    })
                }
            })
            put("healthLogs", JSONArray().apply {
                state.healthLogs.filter {
                    it.dateKey == todayKey ||
                        (it.type == "fever_med" &&
                            it.timeMs > 0L &&
                            (nowMs - it.timeMs) in -FeverMedCalculator.FUTURE_TOLERANCE_MS..FeverMedCalculator.WINDOW_MS)
                }.take(40).forEach { log ->
                    put(JSONObject().apply {
                        put("id", log.id)
                        put("type", log.type)
                        put("tempC", log.tempC ?: JSONObject.NULL)
                        put("medGroup", log.medGroup)
                        put("medName", log.medName)
                        put("dose", log.dose)
                        put("subtype", log.subtype)
                        put("tag", log.tag)
                        put("icon", log.icon)
                        put("note", log.note)
                        put("timeMs", log.timeMs)
                        put("timeStr", log.timeStr)
                        put("dateKey", log.dateKey)
                        put("who", log.who)
                    })
                }
            })
            put("logs", JSONArray().apply {
                state.logs.filter { it.dateKey == todayKey }.take(20).forEach { log ->
                    put(JSONObject().apply {
                        put("id", log.id)
                        put("text", log.text)
                        put("who", log.who)
                        put("time", log.time)
                        put("dateKey", log.dateKey)
                    })
                }
            })
        }
        prefs.edit()
            .putString(KEY_CACHED_STATE, json.toString())
            .putString(KEY_CACHED_GEMINI_API_KEY, state.geminiApiKey.trim())
            .apply()
    }

    fun loadCachedState(): CareBoardState {
        val raw = prefs.getString(KEY_CACHED_STATE, null) ?: return CareBoardState()
        return try {
            val obj = JSONObject(raw)
            val sleepObj = obj.optJSONObject("sleepState")
            val sleepState = SleepState(
                isSleeping = sleepObj?.optBoolean("isSleeping", false) ?: false,
                startTime = if (sleepObj != null && !sleepObj.isNull("startTime")) sleepObj.optLong("startTime") else null,
                startStr = sleepObj?.optString("startStr", "") ?: ""
            )

            val sleepLogs = mutableListOf<SleepLog>()
            val sleepArr = obj.optJSONArray("sleepLogs")
            if (sleepArr != null) {
                for (i in 0 until sleepArr.length()) {
                    val item = sleepArr.optJSONObject(i) ?: continue
                    sleepLogs.add(
                        SleepLog(
                            id = item.optLong("id"),
                            startTime = item.optLong("startTime"),
                            endTime = item.optLong("endTime"),
                            startStr = item.optString("startStr"),
                            endStr = item.optString("endStr"),
                            durationMs = item.optLong("durationMs"),
                            durationStr = item.optString("durationStr"),
                            dateKey = item.optString("dateKey"),
                            who = item.optString("who")
                        )
                    )
                }
            }

            val mealLogs = mutableListOf<MealLog>()
            val mealArr = obj.optJSONArray("mealLogs")
            if (mealArr != null) {
                for (i in 0 until mealArr.length()) {
                    val item = mealArr.optJSONObject(i) ?: continue
                    mealLogs.add(
                        MealLog(
                            id = item.optLong("id"),
                            category = item.optString("category"),
                            icon = item.optString("icon"),
                            note = item.optString("note"),
                            timeStr = item.optString("timeStr"),
                            dateKey = item.optString("dateKey"),
                            who = item.optString("who")
                        )
                    )
                }
            }

            val healthLogs = mutableListOf<HealthLog>()
            val healthArr = obj.optJSONArray("healthLogs")
            if (healthArr != null) {
                for (i in 0 until healthArr.length()) {
                    val item = healthArr.optJSONObject(i) ?: continue
                    val parsedTempC = if (!item.isNull("tempC")) {
                        item.optDouble("tempC", Double.NaN).takeIf { !it.isNaN() }
                    } else {
                        null
                    }
                    healthLogs.add(
                        HealthLog(
                            id = item.optLong("id"),
                            type = item.optString("type"),
                            tempC = parsedTempC,
                            medGroup = item.optString("medGroup"),
                            medName = item.optString("medName"),
                            dose = item.optString("dose"),
                            subtype = item.optString("subtype"),
                            tag = item.optString("tag"),
                            icon = item.optString("icon"),
                            note = item.optString("note"),
                            timeMs = item.optLong("timeMs"),
                            timeStr = item.optString("timeStr"),
                            dateKey = item.optString("dateKey"),
                            who = item.optString("who")
                        )
                    )
                }
            }

            val logs = mutableListOf<ActionLog>()
            val logArr = obj.optJSONArray("logs")
            if (logArr != null) {
                for (i in 0 until logArr.length()) {
                    val item = logArr.optJSONObject(i) ?: continue
                    logs.add(
                        ActionLog(
                            id = item.optLong("id"),
                            text = item.optString("text"),
                            who = item.optString("who"),
                            time = item.optString("time"),
                            dateKey = item.optString("dateKey")
                        )
                    )
                }
            }

            CareBoardState(
                isAtDaycare = obj.optBoolean("isAtDaycare", false),
                isOuting = obj.optBoolean("isOuting", false),
                outingMemo = obj.optString("outingMemo", ""),
                currentStatus = obj.optString("currentStatus", "아직 오늘 기록이 없어요"),
                currentStatusSub = obj.optString("currentStatusSub", ""),
                sleepState = sleepState,
                sleepLogs = sleepLogs,
                mealLogs = mealLogs,
                healthLogs = healthLogs,
                logs = logs
            )
        } catch (_: Exception) {
            CareBoardState()
        }
    }

    fun enqueuePendingWrite(write: PendingCareWrite) {
        synchronized(queueLock) {
            val nowMs = System.currentTimeMillis()
            val current = PendingWriteQueue.fromJson(prefs.getString(KEY_PENDING_WRITE_QUEUE, null))
            val updated = PendingWriteQueue.enqueue(current, write, nowMs)
            prefs.edit().putString(KEY_PENDING_WRITE_QUEUE, PendingWriteQueue.toJson(updated)).apply()
        }
    }

    fun loadPendingWrites(nowMs: Long = System.currentTimeMillis()): List<PendingCareWrite> {
        synchronized(queueLock) {
            val raw = prefs.getString(KEY_PENDING_WRITE_QUEUE, null) ?: return emptyList()
            val parsed = PendingWriteQueue.fromJson(raw)
            val pruned = PendingWriteQueue.pruneAndCap(parsed, nowMs)
            if (pruned.size != parsed.size) {
                prefs.edit().putString(KEY_PENDING_WRITE_QUEUE, PendingWriteQueue.toJson(pruned)).apply()
            }
            return pruned
        }
    }

    fun removePendingWrite(clientEventId: Long): Boolean {
        synchronized(queueLock) {
            val raw = prefs.getString(KEY_PENDING_WRITE_QUEUE, null) ?: return false
            val parsed = PendingWriteQueue.fromJson(raw)
            val remaining = PendingWriteQueue.removeByEventId(parsed, clientEventId)
            if (remaining.size != parsed.size) {
                prefs.edit().putString(KEY_PENDING_WRITE_QUEUE, PendingWriteQueue.toJson(remaining)).commit()
                return true
            }
            return false
        }
    }

    fun removePendingWrites(clientEventIds: Set<Long>): Int {
        if (clientEventIds.isEmpty()) return 0
        synchronized(queueLock) {
            val raw = prefs.getString(KEY_PENDING_WRITE_QUEUE, null) ?: return 0
            val parsed = PendingWriteQueue.fromJson(raw)
            val remaining = PendingWriteQueue.removeByEventIds(parsed, clientEventIds)
            val removed = parsed.size - remaining.size
            if (removed > 0) {
                prefs.edit().putString(KEY_PENDING_WRITE_QUEUE, PendingWriteQueue.toJson(remaining)).commit()
            }
            return removed
        }
    }

    fun containsPendingWrite(clientEventId: Long): Boolean {
        if (clientEventId <= 0L) return false
        synchronized(queueLock) {
            val raw = prefs.getString(KEY_PENDING_WRITE_QUEUE, null) ?: return false
            return PendingWriteQueue.fromJson(raw).any { it.clientEventId == clientEventId }
        }
    }

    fun pruneExpiredPendingWrites(nowMs: Long = System.currentTimeMillis()): Int {
        synchronized(queueLock) {
            val raw = prefs.getString(KEY_PENDING_WRITE_QUEUE, null) ?: return 0
            val parsed = PendingWriteQueue.fromJson(raw)
            val pruned = PendingWriteQueue.pruneAndCap(parsed, nowMs)
            if (pruned.size != parsed.size) {
                prefs.edit().putString(KEY_PENDING_WRITE_QUEUE, PendingWriteQueue.toJson(pruned)).apply()
            }
            return parsed.size - pruned.size
        }
    }

    fun hasPendingWrites(): Boolean = loadPendingWrites().isNotEmpty()

    fun loadEffectiveState(): CareBoardState {
        val base = loadCachedState()
        val pending = loadPendingWrites()
        return PendingWriteQueue.applyOptimistically(base, pending)
    }

    companion object {
        private val queueLock = Any()
        private const val PREFS_NAME = "jiho_care_prefs"
        private const val UNDO_PREFS_NAME = "jiho_care_undo_prefs"
        const val KEY_UNDO_LEDGER = "undo_ledger_entries"
        const val KEY_UNDO_SEQUENCE = "undo_ledger_sequence"
        private const val KEY_ROLE = "my_role"

        fun getUndoPreferences(context: Context): android.content.SharedPreferences {
            return context.applicationContext.getSharedPreferences(UNDO_PREFS_NAME, Context.MODE_PRIVATE)
        }
        private const val KEY_WEB_URL = "web_url"
        private const val KEY_IALIMI_ENABLED = "ialimi_enabled"
        private const val KEY_CHILD_NAME = "child_name"
        private const val KEY_DEBOUNCE_MIN = "debounce_minutes"
        private const val KEY_FAMILY_NOTI_ENABLED = "family_noti_enabled"
        private const val KEY_SMART_REMINDERS_ENABLED = "smart_reminders_enabled"
        private const val KEY_LAST_SUPPLEMENT_REMINDER_DATE_KEY = "last_supplement_reminder_date_key"
        private const val KEY_LAST_SLEEP_REMINDER_START_TIME = "last_sleep_reminder_start_time"
        private const val KEY_LAST_NOTIFIED_EVENT_ID = "last_notified_event_id"
        private const val KEY_LAST_WIDGET_ACTION = "last_widget_action"
        private const val KEY_LAST_WIDGET_ACTION_AT = "last_widget_action_at"
        private const val KEY_CACHED_STATE = "cached_board_state"
        private const val KEY_PENDING_WRITE_QUEUE = "pending_write_queue"
        private const val KEY_SKIPPED_UPDATE_VERSION_CODE = "skipped_update_version_code"
        private const val KEY_CACHED_GEMINI_API_KEY = "cached_gemini_api_key"
    }
}
