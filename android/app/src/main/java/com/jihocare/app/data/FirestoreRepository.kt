package com.jihocare.app.data

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.SetOptions
import kotlinx.coroutines.tasks.await

object FirestoreRepository {

    private const val APP_NAME = "jiho-care-board-app"
    private const val COLLECTION_NAME = "family_boards"
    private const val DOCUMENT_ID = "jiho_main"
    private const val MAX_LOGS = 300

    private var firestoreInstance: FirebaseFirestore? = null

    @Synchronized
    fun ensureInitialized(context: Context): FirebaseFirestore {
        firestoreInstance?.let { return it }

        val existing = FirebaseApp.getApps(context.applicationContext)
            .firstOrNull { it.name == APP_NAME }

        val app = existing ?: FirebaseApp.initializeApp(
            context.applicationContext,
            FirebaseOptions.Builder()
                .setProjectId("jiho-care-board")
                .setApiKey("AIzaSyDSdxlIvExSEMPNRI_X3Cn17jUaMDjoT4w")
                .setApplicationId("1:155432167369:web:41d259c6d742843c432a18")
                .setStorageBucket("jiho-care-board.firebasestorage.app")
                .setGcmSenderId("155432167369")
                .build(),
            APP_NAME
        )

        return FirebaseFirestore.getInstance(app).also {
            firestoreInstance = it
        }
    }

    private fun docRef(context: Context): DocumentReference {
        return ensureInitialized(context).collection(COLLECTION_NAME).document(DOCUMENT_ID)
    }

    suspend fun fetchBoardState(context: Context): CareBoardState {
        val snap = docRef(context).get().await()
        return parseSnapshot(snap)
    }

    fun listenBoardState(
        context: Context,
        onUpdate: (CareBoardState) -> Unit,
        onError: (Exception) -> Unit = {}
    ): ListenerRegistration {
        return docRef(context).addSnapshotListener { snap, error ->
            if (error != null) {
                onError(error)
                return@addSnapshotListener
            }
            if (snap != null && snap.exists()) {
                onUpdate(parseSnapshot(snap))
            }
        }
    }

    data class ActionResult(
        val success: Boolean,
        val toastMessage: String,
        val updatedState: CareBoardState? = null
    )

    suspend fun toggleSleep(context: Context, role: String): ActionResult {
        val db = ensureInitialized(context)
        val ref = docRef(context)
        val nowMs = System.currentTimeMillis()
        val timeStr = TimeUtils.getTimeStr(nowMs)
        val todayKey = TimeUtils.getTodayKey(nowMs)

        var resultMessage = ""
        val updatedState = db.runTransaction { tx ->
            val snap = tx.get(ref)
            val current = parseSnapshot(snap)

            val updates = mutableMapOf<String, Any?>()
            val nextState: CareBoardState

            if (!current.sleepState.isSleeping) {
                val newSleepState = SleepState(isSleeping = true, startTime = nowMs, startStr = timeStr)
                val event = CareEvent(
                    id = nowMs,
                    type = "sleep",
                    title = "🌙 지호 수면 시작",
                    body = "$timeStr · $role",
                    who = role,
                    dateKey = todayKey
                )
                updates["sleepState"] = sleepStateToMap(newSleepState)
                updates["lastEvent"] = eventToMap(event)
                resultMessage = "🌙 수면 시작 기록! ($timeStr)"
                nextState = current.copy(sleepState = newSleepState, lastEvent = event)
            } else {
                val startMs = current.sleepState.startTime ?: nowMs
                val startStr = current.sleepState.startStr.ifBlank { timeStr }
                val durationMs = (nowMs - startMs).coerceAtLeast(0L)
                val durationStr = TimeUtils.formatDuration(durationMs)

                val newLog = SleepLog(
                    id = nowMs,
                    startTime = startMs,
                    endTime = nowMs,
                    startStr = startStr,
                    endStr = timeStr,
                    durationMs = durationMs,
                    durationStr = durationStr,
                    dateKey = todayKey,
                    who = role
                )
                val newSleepLogs = (listOf(newLog) + current.sleepLogs).take(MAX_LOGS)
                val clearedSleep = SleepState(isSleeping = false, startTime = null, startStr = "")
                val event = CareEvent(
                    id = nowMs,
                    type = "sleep",
                    title = "☀️ 지호 기상",
                    body = "$timeStr ($durationStr) · $role",
                    who = role,
                    dateKey = todayKey
                )
                updates["sleepState"] = sleepStateToMap(clearedSleep)
                updates["sleepLogs"] = newSleepLogs.map { sleepLogToMap(it) }
                updates["lastEvent"] = eventToMap(event)
                resultMessage = "☀️ 기상 기록! ($durationStr)"
                nextState = current.copy(
                    sleepState = clearedSleep,
                    sleepLogs = newSleepLogs,
                    lastEvent = event
                )
            }

            if (snap.exists()) {
                tx.update(ref, updates)
            } else {
                tx.set(ref, updates, SetOptions.merge())
            }
            nextState
        }.await()

        CarePrefs(context).saveCachedState(updatedState)
        return ActionResult(true, resultMessage, updatedState)
    }

    suspend fun applySleepIntent(
        context: Context,
        isStart: Boolean,
        role: String,
        eventId: Long = System.currentTimeMillis(),
        timeMs: Long = eventId,
        timeStr: String = TimeUtils.getTimeStr(timeMs),
        dateKey: String = TimeUtils.getTodayKey(timeMs)
    ): ActionResult {
        val db = ensureInitialized(context)
        val ref = docRef(context)

        var resultMessage = ""
        val updatedState = db.runTransaction { tx ->
            val snap = tx.get(ref)
            val current = parseSnapshot(snap)

            if (isStart) {
                if (current.sleepState.isSleeping ||
                    current.sleepLogs.any { it.startTime == eventId }
                ) {
                    resultMessage = "이미 수면 중으로 기록되어 있어요"
                    return@runTransaction current
                }
                val newSleepState = SleepState(isSleeping = true, startTime = timeMs, startStr = timeStr)
                val event = CareEvent(
                    id = eventId,
                    type = "sleep",
                    title = "🌙 지호 수면 시작",
                    body = "$timeStr · $role",
                    who = role,
                    dateKey = dateKey
                )
                val updates = mapOf<String, Any?>(
                    "sleepState" to sleepStateToMap(newSleepState),
                    "lastEvent" to eventToMap(event)
                )
                if (snap.exists()) {
                    tx.update(ref, updates)
                } else {
                    tx.set(ref, updates, SetOptions.merge())
                }
                resultMessage = "🌙 수면 시작 기록! ($timeStr)"
                current.copy(sleepState = newSleepState, lastEvent = event)
            } else {
                if (!current.sleepState.isSleeping ||
                    current.sleepLogs.any { it.id == eventId }
                ) {
                    resultMessage = "이미 기상 상태로 기록되어 있어요"
                    return@runTransaction current
                }
                val startMs = current.sleepState.startTime ?: timeMs
                val startStr = current.sleepState.startStr.ifBlank { timeStr }
                val durationMs = (timeMs - startMs).coerceAtLeast(0L)
                val durationStr = TimeUtils.formatDuration(durationMs)

                val newLog = SleepLog(
                    id = eventId,
                    startTime = startMs,
                    endTime = timeMs,
                    startStr = startStr,
                    endStr = timeStr,
                    durationMs = durationMs,
                    durationStr = durationStr,
                    dateKey = dateKey,
                    who = role
                )
                val newSleepLogs = (listOf(newLog) + current.sleepLogs).take(MAX_LOGS)
                val clearedSleep = SleepState(isSleeping = false, startTime = null, startStr = "")
                val event = CareEvent(
                    id = eventId,
                    type = "sleep",
                    title = "☀️ 지호 기상",
                    body = "$timeStr ($durationStr) · $role",
                    who = role,
                    dateKey = dateKey
                )
                val updates = mapOf<String, Any?>(
                    "sleepState" to sleepStateToMap(clearedSleep),
                    "sleepLogs" to newSleepLogs.map { sleepLogToMap(it) },
                    "lastEvent" to eventToMap(event)
                )
                if (snap.exists()) {
                    tx.update(ref, updates)
                } else {
                    tx.set(ref, updates, SetOptions.merge())
                }
                resultMessage = "☀️ 기상 기록! ($durationStr)"
                current.copy(
                    sleepState = clearedSleep,
                    sleepLogs = newSleepLogs,
                    lastEvent = event
                )
            }
        }.await()

        CarePrefs(context).saveCachedState(updatedState)
        return ActionResult(true, resultMessage, updatedState)
    }

    suspend fun recordMeal(
        context: Context,
        category: String,
        icon: String,
        role: String,
        note: String = "",
        eventId: Long = System.currentTimeMillis(),
        timeMs: Long = eventId,
        timeStr: String = TimeUtils.getTimeStr(timeMs),
        dateKey: String = TimeUtils.getTodayKey(timeMs)
    ): ActionResult {
        val db = ensureInitialized(context)
        val ref = docRef(context)

        val updatedState = db.runTransaction { tx ->
            val snap = tx.get(ref)
            val current = parseSnapshot(snap)

            if (current.mealLogs.any { it.id == eventId }) {
                return@runTransaction current
            }

            val newLog = MealLog(
                id = eventId,
                category = category,
                icon = icon,
                note = note,
                timeStr = timeStr,
                dateKey = dateKey,
                who = role
            )
            val newMealLogs = (listOf(newLog) + current.mealLogs).take(MAX_LOGS)
            val bodyText = if (note.isNotBlank()) "$timeStr · $note · $role" else "$timeStr · $role"
            val event = CareEvent(
                id = eventId,
                type = "meal",
                title = "$icon 지호 $category",
                body = bodyText,
                who = role,
                dateKey = dateKey
            )

            val updates = mapOf<String, Any?>(
                "mealLogs" to newMealLogs.map { mealLogToMap(it) },
                "lastEvent" to eventToMap(event)
            )
            if (snap.exists()) {
                tx.update(ref, updates)
            } else {
                tx.set(ref, updates, SetOptions.merge())
            }
            current.copy(mealLogs = newMealLogs, lastEvent = event)
        }.await()

        CarePrefs(context).saveCachedState(updatedState)
        return ActionResult(true, "$icon $category 기록 완료! ($timeStr)", updatedState)
    }

    suspend fun recordBowel(
        context: Context,
        subtype: String,
        icon: String,
        role: String,
        note: String = "",
        eventId: Long = System.currentTimeMillis(),
        timeMs: Long = eventId,
        timeStr: String = TimeUtils.getTimeStr(timeMs),
        dateKey: String = TimeUtils.getTodayKey(timeMs)
    ): ActionResult {
        val db = ensureInitialized(context)
        val ref = docRef(context)

        val updatedState = db.runTransaction { tx ->
            val snap = tx.get(ref)
            val current = parseSnapshot(snap)

            if (current.healthLogs.any { it.id == eventId }) {
                return@runTransaction current
            }

            val newEntry = HealthLog(
                id = eventId,
                type = "bowel",
                subtype = subtype,
                icon = icon,
                note = note,
                timeMs = timeMs,
                timeStr = timeStr,
                dateKey = dateKey,
                who = role
            )
            val newHealthLogs = (listOf(newEntry) + current.healthLogs).take(MAX_LOGS)
            val bodyText = if (note.isNotBlank()) "$timeStr · $note · $role" else "$timeStr · $role"
            val event = CareEvent(
                id = eventId,
                type = "health",
                title = "$icon 지호 배변 ($subtype)",
                body = bodyText,
                who = role,
                dateKey = dateKey
            )

            val updates = mapOf<String, Any?>(
                "healthLogs" to newHealthLogs.map { healthLogToMap(it) },
                "lastEvent" to eventToMap(event)
            )
            if (snap.exists()) {
                tx.update(ref, updates)
            } else {
                tx.set(ref, updates, SetOptions.merge())
            }
            current.copy(healthLogs = newHealthLogs, lastEvent = event)
        }.await()

        CarePrefs(context).saveCachedState(updatedState)
        return ActionResult(true, "$icon $subtype 기록 완료! ($timeStr)", updatedState)
    }

    suspend fun recordCondition(
        context: Context,
        tag: String,
        icon: String,
        role: String,
        note: String = "",
        eventId: Long = System.currentTimeMillis(),
        timeMs: Long = eventId,
        timeStr: String = TimeUtils.getTimeStr(timeMs),
        dateKey: String = TimeUtils.getTodayKey(timeMs)
    ): ActionResult {
        val db = ensureInitialized(context)
        val ref = docRef(context)

        val updatedState = db.runTransaction { tx ->
            val snap = tx.get(ref)
            val current = parseSnapshot(snap)

            if (current.healthLogs.any { it.id == eventId }) {
                return@runTransaction current
            }

            val newEntry = HealthLog(
                id = eventId,
                type = "condition",
                tag = tag,
                icon = icon,
                note = note,
                timeMs = timeMs,
                timeStr = timeStr,
                dateKey = dateKey,
                who = role
            )
            val newHealthLogs = (listOf(newEntry) + current.healthLogs).take(MAX_LOGS)
            val bodyText = if (note.isNotBlank()) "$timeStr · $note · $role" else "$timeStr · $role"
            val event = CareEvent(
                id = eventId,
                type = "health",
                title = "$icon 지호 컨디션 ($tag)",
                body = bodyText,
                who = role,
                dateKey = dateKey
            )

            val updates = mapOf<String, Any?>(
                "healthLogs" to newHealthLogs.map { healthLogToMap(it) },
                "lastEvent" to eventToMap(event)
            )
            if (snap.exists()) {
                tx.update(ref, updates)
            } else {
                tx.set(ref, updates, SetOptions.merge())
            }
            current.copy(healthLogs = newHealthLogs, lastEvent = event)
        }.await()

        CarePrefs(context).saveCachedState(updatedState)
        return ActionResult(true, "$icon $tag 기록 완료! ($timeStr)", updatedState)
    }

    suspend fun recordFeverMed(
        context: Context,
        medGroup: String,
        role: String,
        dose: String = "",
        note: String = "",
        eventId: Long = System.currentTimeMillis(),
        timeMs: Long = eventId,
        timeStr: String = TimeUtils.getTimeStr(timeMs),
        dateKey: String = TimeUtils.getTodayKey(timeMs)
    ): ActionResult {
        val db = ensureInitialized(context)
        val ref = docRef(context)
        val medName = FeverMedCalculator.medNameFor(medGroup)

        val updatedState = db.runTransaction { tx ->
            val snap = tx.get(ref)
            val current = parseSnapshot(snap)

            if (current.healthLogs.any { it.id == eventId }) {
                return@runTransaction current
            }

            val newEntry = HealthLog(
                id = eventId,
                type = "fever_med",
                medGroup = medGroup,
                medName = medName,
                dose = dose,
                note = note,
                timeMs = timeMs,
                timeStr = timeStr,
                dateKey = dateKey,
                who = role
            )
            val newHealthLogs = (listOf(newEntry) + current.healthLogs).take(MAX_LOGS)
            val bodyText = listOf(timeStr, dose, note, role)
                .filter { it.isNotBlank() }
                .joinToString(" · ")
            val event = CareEvent(
                id = eventId,
                type = "health",
                title = "💊 지호 해열제 ($medName)",
                body = bodyText,
                who = role,
                dateKey = dateKey
            )

            val updates = mapOf<String, Any?>(
                "healthLogs" to newHealthLogs.map { healthLogToMap(it) },
                "lastEvent" to eventToMap(event)
            )
            if (snap.exists()) {
                tx.update(ref, updates)
            } else {
                tx.set(ref, updates, SetOptions.merge())
            }
            current.copy(healthLogs = newHealthLogs, lastEvent = event)
        }.await()

        CarePrefs(context).saveCachedState(updatedState)
        return ActionResult(true, "💊 $medName 기록 완료! ($timeStr)", updatedState)
    }

    suspend fun recordIalimiDaycare(
        context: Context,
        parsedTimeStr: String,
        eventKey: String,
        explicitType: String? = null,
        bypassDebounce: Boolean = false
    ): ActionResult {
        val prefs = CarePrefs(context)
        val db = ensureInitialized(context)
        val ref = docRef(context)
        val nowMs = System.currentTimeMillis()
        val todayKey = TimeUtils.getTodayKey(nowMs)

        var outcomeMsg = ""
        var recorded = false

        val updatedState = db.runTransaction { tx ->
            val snap = tx.get(ref)
            val current = parseSnapshot(snap)

            val decision = DaycareDecisionEngine.decide(
                state = current,
                eventKey = if (bypassDebounce) "" else eventKey,
                explicitType = explicitType,
                todayKey = todayKey,
                nowMs = nowMs,
                debounceMinutes = if (bypassDebounce) 0 else prefs.debounceMinutes
            )

            when (decision) {
                is DaycareDecision.Skip -> {
                    outcomeMsg = decision.reason
                    recorded = false
                    current
                }
                is DaycareDecision.Record -> {
                    val isDropoff = decision.isDropoff
                    val icon = if (isDropoff) "🎒" else "🏡"
                    val label = if (isDropoff) "어린이집 등원 완료" else "어린이집 하원 완료"
                    val who = "아이알리미"

                    val newLog = ActionLog(
                        id = nowMs,
                        text = "$icon $label",
                        who = who,
                        time = parsedTimeStr,
                        dateKey = todayKey
                    )
                    val newLogs = (listOf(newLog) + current.logs).take(MAX_LOGS)
                    val statusText = "$icon $label"
                    val statusSub = "$parsedTimeStr · ${who} 자동 확인"
                    val event = CareEvent(
                        id = nowMs,
                        type = "daycare",
                        title = "$icon 지호 ${if (isDropoff) "등원" else "하원"} 완료",
                        body = "$parsedTimeStr · 아이알리미 자동 인식",
                        who = who,
                        dateKey = todayKey
                    )

                    val updates = mapOf<String, Any?>(
                        "isAtDaycare" to isDropoff,
                        "currentStatus" to statusText,
                        "currentStatusSub" to statusSub,
                        "logs" to newLogs.map { actionLogToMap(it) },
                        "lastEvent" to eventToMap(event),
                        "lastIalimiEventKey" to eventKey,
                        "lastIalimiAt" to nowMs
                    )
                    if (snap.exists()) {
                        tx.update(ref, updates)
                    } else {
                        tx.set(ref, updates, SetOptions.merge())
                    }

                    recorded = true
                    outcomeMsg = "$icon $label ($parsedTimeStr)"
                    current.copy(
                        isAtDaycare = isDropoff,
                        currentStatus = statusText,
                        currentStatusSub = statusSub,
                        logs = newLogs,
                        lastEvent = event,
                        lastIalimiEventKey = eventKey,
                        lastIalimiAt = nowMs
                    )
                }
            }
        }.await()

        prefs.saveCachedState(updatedState)
        return ActionResult(recorded, outcomeMsg, updatedState)
    }

    fun parseSnapshot(snap: DocumentSnapshot): CareBoardState {
        if (!snap.exists()) return CareBoardState()
        val data = snap.data ?: return CareBoardState()

        val sleepMap = data["sleepState"] as? Map<*, *>
        val sleepState = SleepState(
            isSleeping = sleepMap?.get("isSleeping") as? Boolean ?: false,
            startTime = (sleepMap?.get("startTime") as? Number)?.toLong(),
            startStr = sleepMap?.get("startStr") as? String ?: ""
        )

        val sleepLogs = (data["sleepLogs"] as? List<*>)?.mapNotNull { item ->
            val m = item as? Map<*, *> ?: return@mapNotNull null
            SleepLog(
                id = (m["id"] as? Number)?.toLong() ?: 0L,
                startTime = (m["startTime"] as? Number)?.toLong() ?: 0L,
                endTime = (m["endTime"] as? Number)?.toLong() ?: 0L,
                startStr = m["startStr"] as? String ?: "",
                endStr = m["endStr"] as? String ?: "",
                durationMs = (m["durationMs"] as? Number)?.toLong() ?: 0L,
                durationStr = m["durationStr"] as? String ?: "",
                dateKey = m["dateKey"] as? String ?: "",
                who = m["who"] as? String ?: ""
            )
        } ?: emptyList()

        val mealLogs = (data["mealLogs"] as? List<*>)?.mapNotNull { item ->
            val m = item as? Map<*, *> ?: return@mapNotNull null
            MealLog(
                id = (m["id"] as? Number)?.toLong() ?: 0L,
                category = m["category"] as? String ?: "",
                icon = m["icon"] as? String ?: "",
                note = m["note"] as? String ?: "",
                timeStr = m["timeStr"] as? String ?: "",
                dateKey = m["dateKey"] as? String ?: "",
                who = m["who"] as? String ?: ""
            )
        } ?: emptyList()

        val healthLogs = (data["healthLogs"] as? List<*>)?.mapNotNull { item ->
            val m = item as? Map<*, *> ?: return@mapNotNull null
            parseHealthLog(m)
        } ?: emptyList()

        val logs = (data["logs"] as? List<*>)?.mapNotNull { item ->
            val m = item as? Map<*, *> ?: return@mapNotNull null
            ActionLog(
                id = (m["id"] as? Number)?.toLong() ?: 0L,
                text = m["text"] as? String ?: "",
                who = m["who"] as? String ?: "",
                time = m["time"] as? String ?: "",
                dateKey = m["dateKey"] as? String ?: ""
            )
        } ?: emptyList()

        val eventMap = data["lastEvent"] as? Map<*, *>
        val lastEvent = if (eventMap != null) {
            CareEvent(
                id = (eventMap["id"] as? Number)?.toLong() ?: 0L,
                type = eventMap["type"] as? String ?: "",
                title = eventMap["title"] as? String ?: "",
                body = eventMap["body"] as? String ?: "",
                who = eventMap["who"] as? String ?: "",
                dateKey = eventMap["dateKey"] as? String ?: ""
            )
        } else {
            null
        }

        return CareBoardState(
            isAtDaycare = data["isAtDaycare"] as? Boolean ?: false,
            isOuting = data["isOuting"] as? Boolean ?: false,
            outingMemo = data["outingMemo"] as? String ?: "",
            currentStatus = data["currentStatus"] as? String ?: "아직 오늘 기록이 없어요",
            currentStatusSub = data["currentStatusSub"] as? String ?: "",
            sleepState = sleepState,
            sleepLogs = sleepLogs,
            mealLogs = mealLogs,
            healthLogs = healthLogs,
            logs = logs,
            lastEvent = lastEvent,
            lastIalimiEventKey = data["lastIalimiEventKey"] as? String ?: "",
            lastIalimiAt = (data["lastIalimiAt"] as? Number)?.toLong() ?: 0L,
            geminiApiKey = (data["geminiApiKey"] as? String)?.trim() ?: ""
        )
    }

    private fun sleepStateToMap(s: SleepState) = mapOf<String, Any?>(
        "isSleeping" to s.isSleeping,
        "startTime" to s.startTime,
        "startStr" to s.startStr
    )

    private fun sleepLogToMap(l: SleepLog) = mapOf<String, Any?>(
        "id" to l.id,
        "startTime" to l.startTime,
        "endTime" to l.endTime,
        "startStr" to l.startStr,
        "endStr" to l.endStr,
        "durationMs" to l.durationMs,
        "durationStr" to l.durationStr,
        "dateKey" to l.dateKey,
        "who" to l.who
    )

    private fun mealLogToMap(l: MealLog) = mapOf<String, Any?>(
        "id" to l.id,
        "category" to l.category,
        "icon" to l.icon,
        "note" to l.note,
        "timeStr" to l.timeStr,
        "dateKey" to l.dateKey,
        "who" to l.who
    )

    private val KNOWN_HEALTH_LOG_KEYS = setOf(
        "id", "type", "tempC", "medGroup", "medName", "dose",
        "subtype", "tag", "icon", "note", "timeMs", "timeStr", "dateKey", "who"
    )

    internal fun parseHealthLog(m: Map<*, *>): HealthLog {
        val extras = mutableMapOf<String, Any?>()
        for ((k, v) in m) {
            val key = k as? String ?: continue
            if (key !in KNOWN_HEALTH_LOG_KEYS) {
                extras[key] = v
            }
        }
        return HealthLog(
            id = (m["id"] as? Number)?.toLong() ?: 0L,
            type = m["type"] as? String ?: "",
            tempC = (m["tempC"] as? Number)?.toDouble(),
            medGroup = m["medGroup"] as? String ?: "",
            medName = m["medName"] as? String ?: "",
            dose = m["dose"] as? String ?: "",
            subtype = m["subtype"] as? String ?: "",
            tag = m["tag"] as? String ?: "",
            icon = m["icon"] as? String ?: "",
            note = m["note"] as? String ?: "",
            timeMs = (m["timeMs"] as? Number)?.toLong() ?: 0L,
            timeStr = m["timeStr"] as? String ?: "",
            dateKey = m["dateKey"] as? String ?: "",
            who = m["who"] as? String ?: "",
            extraFields = extras
        )
    }

    internal fun healthLogToMap(l: HealthLog): Map<String, Any?> {
        val map = linkedMapOf<String, Any?>()
        if (l.extraFields.isNotEmpty()) {
            map.putAll(l.extraFields)
        }
        map["id"] = l.id
        map["type"] = l.type
        when (l.type) {
            "temp" -> {
                if (l.tempC != null) {
                    map["tempC"] = l.tempC
                }
            }
            "fever_med" -> {
                map["medGroup"] = l.medGroup
                map["medName"] = l.medName
                map["dose"] = l.dose
            }
            "bowel" -> {
                map["subtype"] = l.subtype
                map["icon"] = l.icon
            }
            "condition" -> {
                map["tag"] = l.tag
                map["icon"] = l.icon
            }
            else -> {
                if (l.tempC != null) map["tempC"] = l.tempC
                if (l.medGroup.isNotEmpty()) map["medGroup"] = l.medGroup
                if (l.medName.isNotEmpty()) map["medName"] = l.medName
                if (l.dose.isNotEmpty()) map["dose"] = l.dose
                if (l.subtype.isNotEmpty()) map["subtype"] = l.subtype
                if (l.tag.isNotEmpty()) map["tag"] = l.tag
                if (l.icon.isNotEmpty()) map["icon"] = l.icon
            }
        }
        map["note"] = l.note
        map["timeMs"] = l.timeMs
        map["timeStr"] = l.timeStr
        map["dateKey"] = l.dateKey
        map["who"] = l.who
        return map
    }

    private fun actionLogToMap(l: ActionLog) = mapOf<String, Any?>(
        "id" to l.id,
        "text" to l.text,
        "who" to l.who,
        "time" to l.time,
        "dateKey" to l.dateKey
    )

    private fun eventToMap(e: CareEvent) = mapOf<String, Any?>(
        "id" to e.id,
        "type" to e.type,
        "title" to e.title,
        "body" to e.body,
        "who" to e.who,
        "dateKey" to e.dateKey
    )
}
