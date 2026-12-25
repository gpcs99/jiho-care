package com.jihocare.app.widget

import com.jihocare.app.data.SleepState
import org.json.JSONArray
import org.json.JSONObject

object UndoDomain {
    const val MEAL = "meal"
    const val HEALTH = "health"
    const val SLEEP_START = "sleep_start"
    const val SLEEP_END = "sleep_end"
    const val SLEEP_RANGE = "sleep_range"
    const val DAYCARE = "daycare"
    const val CHECKLIST = "checklist"

    val SUPPORTED: Set<String> = setOf(
        MEAL,
        HEALTH,
        SLEEP_START,
        SLEEP_END,
        SLEEP_RANGE,
        DAYCARE,
        CHECKLIST
    )
}

object UndoSource {
    const val WIDGET_BUTTON = "widget_button"
    const val QUICK_PICKER = "quick_picker"
    const val VOICE_POPUP = "voice_popup"
}

enum class UndoStatus {
    PENDING,
    PROCESSING,
    UNDONE,
    EXPIRED;

    companion object {
        fun fromString(raw: String?): UndoStatus {
            return entries.firstOrNull { it.name == raw } ?: EXPIRED
        }
    }
}

data class UndoTarget(
    val domain: String,
    val recordId: Long,
    val prevSleepState: SleepState? = null,
    val prevLastEventId: Long? = null,
    val eventId: Long = recordId
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("domain", domain)
        put("recordId", recordId)
        put("eventId", eventId)
        if (prevLastEventId != null) {
            put("prevLastEventId", prevLastEventId)
        }
        if (prevSleepState != null) {
            put(
                "prevSleepState",
                JSONObject().apply {
                    put("isSleeping", prevSleepState.isSleeping)
                    put("startTime", prevSleepState.startTime ?: JSONObject.NULL)
                    put("startStr", prevSleepState.startStr)
                }
            )
        }
    }

    companion object {
        fun fromJson(obj: JSONObject?): UndoTarget? {
            if (obj == null) return null
            val domain = obj.optString("domain", "").trim()
            val recordId = obj.optLong("recordId", 0L)
            if (domain !in UndoDomain.SUPPORTED || recordId <= 0L) return null

            val eventId = obj.optLong("eventId", recordId).let { if (it > 0L) it else recordId }
            val prevLastEventId = if (obj.has("prevLastEventId") && !obj.isNull("prevLastEventId")) {
                obj.optLong("prevLastEventId", 0L).takeIf { it > 0L }
            } else {
                null
            }

            val prevSleepObj = obj.optJSONObject("prevSleepState")
            val prevSleepState = if (prevSleepObj != null) {
                val startTime = if (prevSleepObj.has("startTime") && !prevSleepObj.isNull("startTime")) {
                    prevSleepObj.optLong("startTime", 0L).takeIf { it > 0L }
                } else {
                    null
                }
                SleepState(
                    isSleeping = prevSleepObj.optBoolean("isSleeping", false),
                    startTime = startTime,
                    startStr = prevSleepObj.optString("startStr", "")
                )
            } else {
                null
            }

            return UndoTarget(
                domain = domain,
                recordId = recordId,
                prevSleepState = prevSleepState,
                prevLastEventId = prevLastEventId,
                eventId = eventId
            )
        }
    }
}

data class UndoEntry(
    val undoToken: String,
    val notificationId: Int,
    val requestCode: Int,
    val createdAtMs: Long,
    val expiresAtMs: Long,
    val status: UndoStatus,
    val source: String,
    val summary: String,
    val targets: List<UndoTarget>
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("undoToken", undoToken)
        put("notificationId", notificationId)
        put("requestCode", requestCode)
        put("createdAtMs", createdAtMs)
        put("expiresAtMs", expiresAtMs)
        put("status", status.name)
        put("source", source)
        put("summary", summary)
        put(
            "targets",
            JSONArray().apply {
                targets.forEach { put(it.toJson()) }
            }
        )
    }

    companion object {
        fun fromJson(obj: JSONObject?): UndoEntry? {
            if (obj == null) return null
            val token = obj.optString("undoToken", "").trim()
            if (token.isEmpty()) return null

            val targetsArr = obj.optJSONArray("targets") ?: return null
            val targets = mutableListOf<UndoTarget>()
            for (i in 0 until targetsArr.length()) {
                val target = UndoTarget.fromJson(targetsArr.optJSONObject(i))
                if (target != null) targets.add(target)
            }
            if (targets.isEmpty()) return null

            return UndoEntry(
                undoToken = token,
                notificationId = obj.optInt("notificationId", UndoRegistry.NOTI_ID_BASE),
                requestCode = obj.optInt("requestCode", UndoRegistry.REQ_CODE_BASE),
                createdAtMs = obj.optLong("createdAtMs", 0L),
                expiresAtMs = obj.optLong("expiresAtMs", 0L),
                status = UndoStatus.fromString(obj.optString("status", "")),
                source = obj.optString("source", UndoSource.WIDGET_BUTTON),
                summary = obj.optString("summary", ""),
                targets = targets
            )
        }
    }
}

data class VoiceUndoPayload(
    val summary: String,
    val targets: List<UndoTarget>,
    val detail: String = ""
)

object UndoJsonCodec {

    fun entriesToJson(entries: List<UndoEntry>): String {
        val arr = JSONArray()
        entries.forEach { arr.put(it.toJson()) }
        return arr.toString()
    }

    fun entriesFromJson(raw: String?): List<UndoEntry> {
        if (raw.isNullOrBlank()) return emptyList()
        return try {
            val arr = JSONArray(raw)
            val result = mutableListOf<UndoEntry>()
            for (i in 0 until arr.length()) {
                val entry = UndoEntry.fromJson(arr.optJSONObject(i))
                if (entry != null) result.add(entry)
            }
            result
        } catch (_: Exception) {
            emptyList()
        }
    }

    /**
     * Parses JSON payload emitted by js/voiceHeadless.js:
     * { "summary": "...", "targets": [ { "domain": "meal", "recordId": 123, ... } ] }
     * Also accepts a bare JSON array of target objects for forward compatibility.
     */
    fun parseVoiceUndoPayload(raw: String?, fallbackSummary: String = ""): VoiceUndoPayload? {
        if (raw.isNullOrBlank()) return null
        return try {
            val trimmed = raw.trim()
            val targets = mutableListOf<UndoTarget>()
            var summary = fallbackSummary.trim()
            var detail = ""

            if (trimmed.startsWith("[")) {
                val arr = JSONArray(trimmed)
                for (i in 0 until arr.length()) {
                    UndoTarget.fromJson(arr.optJSONObject(i))?.let { targets.add(it) }
                }
            } else {
                val obj = JSONObject(trimmed)
                val parsedSummary = obj.optString("summary", "").trim()
                if (parsedSummary.isNotEmpty()) {
                    summary = parsedSummary
                }
                detail = if (obj.has("detail") && !obj.isNull("detail")) {
                    obj.optString("detail", "").trim()
                } else {
                    ""
                }
                val arr = obj.optJSONArray("targets") ?: obj.optJSONArray("undoEntries")
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        UndoTarget.fromJson(arr.optJSONObject(i))?.let { targets.add(it) }
                    }
                }
            }

            if (targets.isEmpty()) {
                null
            } else {
                VoiceUndoPayload(
                    summary = summary.ifBlank { formatFallbackSummary(targets.size) },
                    targets = targets,
                    detail = detail
                )
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun formatFallbackSummary(count: Int): String {
        return if (count <= 1) "음성 기록" else "음성 기록 ${count}건"
    }
}
