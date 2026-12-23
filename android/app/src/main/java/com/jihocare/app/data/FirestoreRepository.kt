package com.jihocare.app.data

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.SetOptions
import com.jihocare.app.widget.UndoDomain
import com.jihocare.app.widget.UndoTarget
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
        val updatedState: CareBoardState? = null,
        val mutated: Boolean = success,
        val prevSleepState: SleepState? = null
    )

    data class RollbackResult(
        val rolledBackCount: Int,
        val skippedCount: Int,
        val updatedState: CareBoardState? = null
    )

    internal data class RollbackComputation(
        val nextState: CareBoardState,
        val nextChecklist: List<Map<String, Any?>>,
        val changedFields: Set<String>,
        val rolledBackCount: Int,
        val skippedCount: Int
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
        var didMutate = false
        var capturedPrevSleep: SleepState? = null
        val updatedState = db.runTransaction { tx ->
            didMutate = false
            capturedPrevSleep = null
            val snap = tx.get(ref)
            val current = parseSnapshot(snap)

            if (isStart) {
                if (current.sleepState.isSleeping ||
                    current.sleepLogs.any { it.startTime == eventId }
                ) {
                    resultMessage = "이미 수면 중으로 기록되어 있어요"
                    return@runTransaction current
                }
                capturedPrevSleep = current.sleepState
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
                didMutate = true
                resultMessage = "🌙 수면 시작 기록! ($timeStr)"
                current.copy(sleepState = newSleepState, lastEvent = event)
            } else {
                if (!current.sleepState.isSleeping ||
                    current.sleepLogs.any { it.id == eventId }
                ) {
                    resultMessage = "이미 기상 상태로 기록되어 있어요"
                    return@runTransaction current
                }
                capturedPrevSleep = current.sleepState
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
                didMutate = true
                resultMessage = "☀️ 기상 기록! ($durationStr)"
                current.copy(
                    sleepState = clearedSleep,
                    sleepLogs = newSleepLogs,
                    lastEvent = event
                )
            }
        }.await()

        CarePrefs(context).saveCachedState(updatedState)
        return ActionResult(
            success = true,
            toastMessage = resultMessage,
            updatedState = updatedState,
            mutated = didMutate,
            prevSleepState = capturedPrevSleep
        )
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

        var didMutate = false
        val updatedState = db.runTransaction { tx ->
            didMutate = false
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
            didMutate = true
            current.copy(mealLogs = newMealLogs, lastEvent = event)
        }.await()

        CarePrefs(context).saveCachedState(updatedState)
        return ActionResult(true, "$icon $category 기록 완료! ($timeStr)", updatedState, mutated = didMutate)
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

        var didMutate = false
        val updatedState = db.runTransaction { tx ->
            didMutate = false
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
            didMutate = true
            current.copy(healthLogs = newHealthLogs, lastEvent = event)
        }.await()

        CarePrefs(context).saveCachedState(updatedState)
        return ActionResult(true, "$icon $subtype 기록 완료! ($timeStr)", updatedState, mutated = didMutate)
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

        var didMutate = false
        val updatedState = db.runTransaction { tx ->
            didMutate = false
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
            didMutate = true
            current.copy(healthLogs = newHealthLogs, lastEvent = event)
        }.await()

        CarePrefs(context).saveCachedState(updatedState)
        return ActionResult(true, "$icon $tag 기록 완료! ($timeStr)", updatedState, mutated = didMutate)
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

        var didMutate = false
        val updatedState = db.runTransaction { tx ->
            didMutate = false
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
            didMutate = true
            current.copy(healthLogs = newHealthLogs, lastEvent = event)
        }.await()

        CarePrefs(context).saveCachedState(updatedState)
        return ActionResult(true, "💊 $medName 기록 완료! ($timeStr)", updatedState, mutated = didMutate)
    }

    suspend fun rollbackUndoTargets(
        context: Context,
        targets: List<UndoTarget>,
        todayKey: String = TimeUtils.getTodayKey()
    ): RollbackResult {
        if (targets.isEmpty()) return RollbackResult(0, 0, null)

        val db = ensureInitialized(context)
        val ref = docRef(context)

        var rolledBackCount = 0
        var skippedCount = 0
        var docExisted = false

        val updatedState = db.runTransaction { tx ->
            rolledBackCount = 0
            skippedCount = 0
            docExisted = false

            val snap = tx.get(ref)
            if (!snap.exists()) {
                skippedCount = targets.size
                return@runTransaction CareBoardState()
            }
            docExisted = true

            val current = parseSnapshot(snap)
            val rawChecklist = parseRawChecklist(snap.data?.get("checklist"))
            val comp = computeUndoRollback(
                current = current,
                rawChecklist = rawChecklist,
                targets = targets,
                todayKey = todayKey
            )

            rolledBackCount = comp.rolledBackCount
            skippedCount = comp.skippedCount

            if (comp.rolledBackCount == 0 || comp.changedFields.isEmpty()) {
                return@runTransaction current
            }

            val updates = mutableMapOf<String, Any?>()
            if ("mealLogs" in comp.changedFields) {
                updates["mealLogs"] = comp.nextState.mealLogs.map { mealLogToMap(it) }
            }
            if ("healthLogs" in comp.changedFields) {
                updates["healthLogs"] = comp.nextState.healthLogs.map { healthLogToMap(it) }
            }
            if ("sleepLogs" in comp.changedFields) {
                updates["sleepLogs"] = comp.nextState.sleepLogs.map { sleepLogToMap(it) }
            }
            if ("sleepState" in comp.changedFields) {
                updates["sleepState"] = sleepStateToMap(comp.nextState.sleepState)
            }
            if ("logs" in comp.changedFields) {
                updates["logs"] = comp.nextState.logs.map { actionLogToMap(it) }
            }
            if ("status" in comp.changedFields) {
                updates["isAtDaycare"] = comp.nextState.isAtDaycare
                updates["isOuting"] = comp.nextState.isOuting
                updates["outingMemo"] = comp.nextState.outingMemo
                updates["currentStatus"] = comp.nextState.currentStatus
                updates["currentStatusSub"] = comp.nextState.currentStatusSub
            }
            if ("checklist" in comp.changedFields) {
                updates["checklist"] = comp.nextChecklist
            }
            if ("lastEvent" in comp.changedFields) {
                updates["lastEvent"] = comp.nextState.lastEvent?.let { eventToMap(it) }
            }

            if (updates.isNotEmpty()) {
                tx.update(ref, updates)
            }
            comp.nextState
        }.await()

        val finalState = if (docExisted) {
            CarePrefs(context).saveCachedState(updatedState)
            updatedState
        } else {
            null
        }
        return RollbackResult(
            rolledBackCount = rolledBackCount,
            skippedCount = skippedCount,
            updatedState = finalState
        )
    }

    internal fun computeUndoRollback(
        current: CareBoardState,
        rawChecklist: List<Map<String, Any?>> = emptyList(),
        targets: List<UndoTarget>,
        todayKey: String = TimeUtils.getTodayKey()
    ): RollbackComputation {
        var mealLogs = current.mealLogs
        var healthLogs = current.healthLogs
        var sleepLogs = current.sleepLogs
        var sleepState = current.sleepState
        var logs = current.logs
        var isAtDaycare = current.isAtDaycare
        var isOuting = current.isOuting
        var outingMemo = current.outingMemo
        var currentStatus = current.currentStatus
        var currentStatusSub = current.currentStatusSub
        var lastEvent = current.lastEvent
        var checklist = rawChecklist

        val changedFields = mutableSetOf<String>()
        val rolledBackEventIds = mutableSetOf<Long>()
        var rolledBackCount = 0
        var skippedCount = 0

        // Unwind in reverse order so chained multi-action voice operations roll back cleanly
        for (target in targets.asReversed()) {
            when (target.domain) {
                UndoDomain.MEAL -> {
                    val next = mealLogs.filterNot { it.id == target.recordId }
                    if (next.size < mealLogs.size) {
                        mealLogs = next
                        changedFields.add("mealLogs")
                        rolledBackCount++
                        rolledBackEventIds.add(target.recordId)
                        rolledBackEventIds.add(target.eventId)
                    } else {
                        skippedCount++
                    }
                }
                UndoDomain.HEALTH -> {
                    val next = healthLogs.filterNot { it.id == target.recordId }
                    if (next.size < healthLogs.size) {
                        healthLogs = next
                        changedFields.add("healthLogs")
                        rolledBackCount++
                        rolledBackEventIds.add(target.recordId)
                        rolledBackEventIds.add(target.eventId)
                    } else {
                        skippedCount++
                    }
                }
                UndoDomain.SLEEP_START -> {
                    if (sleepState.isSleeping && sleepState.startTime == target.recordId) {
                        sleepState = target.prevSleepState ?: SleepState(
                            isSleeping = false,
                            startTime = null,
                            startStr = ""
                        )
                        changedFields.add("sleepState")
                        rolledBackCount++
                        rolledBackEventIds.add(target.recordId)
                        rolledBackEventIds.add(target.eventId)
                    } else {
                        skippedCount++
                    }
                }
                UndoDomain.SLEEP_END -> {
                    val removed = sleepLogs.firstOrNull { it.id == target.recordId }
                    if (!sleepState.isSleeping && removed != null) {
                        sleepLogs = sleepLogs.filterNot { it.id == target.recordId }
                        sleepState = target.prevSleepState ?: SleepState(
                            isSleeping = true,
                            startTime = removed.startTime,
                            startStr = removed.startStr
                        )
                        changedFields.add("sleepLogs")
                        changedFields.add("sleepState")
                        rolledBackCount++
                        rolledBackEventIds.add(target.recordId)
                        rolledBackEventIds.add(target.eventId)
                    } else {
                        skippedCount++
                    }
                }
                UndoDomain.SLEEP_RANGE -> {
                    val next = sleepLogs.filterNot { it.id == target.recordId }
                    if (next.size < sleepLogs.size) {
                        sleepLogs = next
                        changedFields.add("sleepLogs")
                        rolledBackCount++
                        rolledBackEventIds.add(target.recordId)
                        rolledBackEventIds.add(target.eventId)
                    } else {
                        skippedCount++
                    }
                }
                UndoDomain.DAYCARE -> {
                    val next = logs.filterNot { it.id == target.recordId }
                    if (next.size < logs.size) {
                        logs = next
                        val sortedToday = logs
                            .filter { it.dateKey == todayKey }
                            .sortedWith(
                                compareByDescending<ActionLog> { TimeUtils.parseMinutesOfDay(it.time) ?: -1 }
                                    .thenByDescending { it.id }
                            )
                        if (sortedToday.isEmpty()) {
                            currentStatus = "아직 오늘 기록이 없어요"
                            currentStatusSub = "아래 버튼을 누르면 가족 모두에게 바로 표시됩니다."
                            isAtDaycare = false
                            isOuting = false
                            outingMemo = ""
                        } else {
                            val latest = sortedToday.first()
                            val latestDaycare = sortedToday.firstOrNull {
                                it.text.contains("등원") || it.text.contains("하원")
                            }
                            isAtDaycare = latestDaycare?.text?.contains("등원") == true

                            val latestOuting = sortedToday.firstOrNull {
                                it.text.contains("외출") || it.text.contains("집 도착")
                            }
                            isOuting = latestOuting?.text?.contains("외출 중") == true
                            outingMemo = if (isOuting && latestOuting != null) {
                                OUTING_MEMO_REGEX.find(latestOuting.text)?.groupValues?.getOrNull(1).orEmpty()
                            } else {
                                ""
                            }
                            currentStatus = latest.text
                            currentStatusSub = "${latest.time} · ${latest.who}님이 확인함"
                        }
                        changedFields.add("logs")
                        changedFields.add("status")
                        rolledBackCount++
                        rolledBackEventIds.add(target.recordId)
                        rolledBackEventIds.add(target.eventId)
                    } else {
                        skippedCount++
                    }
                }
                UndoDomain.CHECKLIST -> {
                    val next = checklist.filterNot { item ->
                        (item["id"] as? Number)?.toLong() == target.recordId
                    }
                    if (next.size < checklist.size) {
                        checklist = next
                        changedFields.add("checklist")
                        rolledBackCount++
                        rolledBackEventIds.add(target.recordId)
                        rolledBackEventIds.add(target.eventId)
                    } else {
                        skippedCount++
                    }
                }
                else -> {
                    skippedCount++
                }
            }
        }

        if (rolledBackCount > 0 && lastEvent != null && lastEvent.id in rolledBackEventIds) {
            lastEvent = null
            changedFields.add("lastEvent")
        }

        val nextState = current.copy(
            isAtDaycare = isAtDaycare,
            isOuting = isOuting,
            outingMemo = outingMemo,
            currentStatus = currentStatus,
            currentStatusSub = currentStatusSub,
            sleepState = sleepState,
            sleepLogs = sleepLogs,
            mealLogs = mealLogs,
            healthLogs = healthLogs,
            logs = logs,
            lastEvent = lastEvent
        )

        return RollbackComputation(
            nextState = nextState,
            nextChecklist = checklist,
            changedFields = changedFields,
            rolledBackCount = rolledBackCount,
            skippedCount = skippedCount
        )
    }

    private fun parseRawChecklist(raw: Any?): List<Map<String, Any?>> {
        val list = raw as? List<*> ?: return emptyList()
        return list.mapNotNull { item ->
            val map = item as? Map<*, *> ?: return@mapNotNull null
            val typed = linkedMapOf<String, Any?>()
            for ((k, v) in map) {
                val key = k as? String ?: continue
                typed[key] = v
            }
            typed
        }
    }

    private val OUTING_MEMO_REGEX = Regex("\\(([^)]+)\\)")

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
