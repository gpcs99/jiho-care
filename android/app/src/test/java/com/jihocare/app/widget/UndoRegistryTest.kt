package com.jihocare.app.widget

import com.jihocare.app.data.ActionLog
import com.jihocare.app.data.CareBoardState
import com.jihocare.app.data.CareEvent
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.data.HealthLog
import com.jihocare.app.data.MealLog
import com.jihocare.app.data.SleepLog
import com.jihocare.app.data.SleepState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UndoRegistryTest {

    private class FakeUndoStorage : UndoStorage {
        private var rawJson: String? = null
        private var seq: Long = 0L

        override fun readEntriesJson(): String? = rawJson
        override fun writeEntriesJson(json: String) {
            rawJson = json
        }

        override fun readSequence(): Long = seq
        override fun writeSequence(seq: Long) {
            this.seq = seq
        }
    }

    private val baseMs = 1_766_500_000_000L

    @Test
    fun tryClaimUndo_succeedsOnceWithinWindowAndBlocksDuplicates() {
        val storage = FakeUndoStorage()
        val registry = UndoRegistry(storage)

        val entry = registry.register(
            source = UndoSource.WIDGET_BUTTON,
            summary = "식사 (21:05)",
            targets = listOf(UndoTarget(domain = UndoDomain.MEAL, recordId = 1001L)),
            nowMs = baseMs
        )
        assertNotNull(entry)
        entry!!

        assertEquals(baseMs + UndoRegistry.UNDO_TIMEOUT_MS, entry.expiresAtMs)
        assertEquals(UndoStatus.PENDING, entry.status)

        // First claim succeeds within 9-second window
        val firstClaim = registry.tryClaimUndo(entry.undoToken, baseMs + 4_000L)
        assertTrue(firstClaim is UndoRegistry.ClaimResult.Claimed)
        assertEquals(UndoStatus.PROCESSING, (firstClaim as UndoRegistry.ClaimResult.Claimed).entry.status)

        // Rapid duplicate tap while PROCESSING is rejected idempotently
        val secondClaim = registry.tryClaimUndo(entry.undoToken, baseMs + 4_200L)
        assertTrue(secondClaim is UndoRegistry.ClaimResult.AlreadyHandled)

        // After markUndone, any subsequent tap is still rejected idempotently
        assertTrue(registry.markUndone(entry.undoToken, baseMs + 4_500L))
        val thirdClaim = registry.tryClaimUndo(entry.undoToken, baseMs + 4_700L)
        assertTrue(thirdClaim is UndoRegistry.ClaimResult.AlreadyHandled)
        assertEquals(UndoStatus.UNDONE, (thirdClaim as UndoRegistry.ClaimResult.AlreadyHandled).entry.status)
    }

    @Test
    fun tryClaimUndo_rejectsExpiredEntryAndPersistsExpiredStatus() {
        val storage = FakeUndoStorage()
        val registry = UndoRegistry(storage)

        val entry = registry.register(
            source = UndoSource.QUICK_PICKER,
            summary = "대변 (21:05)",
            targets = listOf(UndoTarget(domain = UndoDomain.HEALTH, recordId = 2001L)),
            nowMs = baseMs
        )!!

        // At exact expiry boundary (nowMs == expiresAtMs) it is still allowed; after expiry it must fail
        val expiredClaim = registry.tryClaimUndo(entry.undoToken, baseMs + UndoRegistry.UNDO_TIMEOUT_MS + 1L)
        assertTrue(expiredClaim is UndoRegistry.ClaimResult.Expired)
        assertEquals(UndoStatus.EXPIRED, (expiredClaim as UndoRegistry.ClaimResult.Expired).entry.status)

        // Verify persisted across a simulated process restart (new UndoRegistry over same storage)
        val restartedRegistry = UndoRegistry(storage)
        val afterRestart = restartedRegistry.tryClaimUndo(entry.undoToken, baseMs + UndoRegistry.UNDO_TIMEOUT_MS + 500L)
        assertTrue(afterRestart is UndoRegistry.ClaimResult.Expired)
    }

    @Test
    fun processDeathSimulation_preservesPendingUndoAcrossRegistryInstances() {
        val storage = FakeUndoStorage()
        val beforeDeath = UndoRegistry(storage)

        val entry = beforeDeath.register(
            source = UndoSource.WIDGET_BUTTON,
            summary = "수면 시작 (21:00)",
            targets = listOf(
                UndoTarget(
                    domain = UndoDomain.SLEEP_START,
                    recordId = baseMs,
                    prevSleepState = SleepState(isSleeping = false, startTime = null, startStr = "")
                )
            ),
            nowMs = baseMs
        )!!

        // Simulate app process kill & cold restart with fresh UndoRegistry reading persisted storage
        val afterRestart = UndoRegistry(storage)
        val claim = afterRestart.tryClaimUndo(entry.undoToken, baseMs + 3_000L)
        assertTrue(claim is UndoRegistry.ClaimResult.Claimed)
        val claimedEntry = (claim as UndoRegistry.ClaimResult.Claimed).entry
        assertEquals(entry.undoToken, claimedEntry.undoToken)
        assertEquals(1, claimedEntry.targets.size)
        assertEquals(UndoDomain.SLEEP_START, claimedEntry.targets.first().domain)
        assertEquals(baseMs, claimedEntry.targets.first().recordId)
        assertFalse(claimedEntry.targets.first().prevSleepState!!.isSleeping)
    }

    @Test
    fun rapidConsecutiveRecords_generateDistinctTokensNotificationIdsAndRequestCodes() {
        val storage = FakeUndoStorage()
        val registry = UndoRegistry(storage)

        val first = registry.register(
            source = UndoSource.WIDGET_BUTTON,
            summary = "식사 (21:00)",
            targets = listOf(UndoTarget(domain = UndoDomain.MEAL, recordId = 3001L)),
            nowMs = baseMs
        )!!
        val second = registry.register(
            source = UndoSource.WIDGET_BUTTON,
            summary = "영양제 (21:00)",
            targets = listOf(UndoTarget(domain = UndoDomain.MEAL, recordId = 3002L)),
            nowMs = baseMs
        )!!
        val third = registry.register(
            source = UndoSource.QUICK_PICKER,
            summary = "대변 (21:00)",
            targets = listOf(UndoTarget(domain = UndoDomain.HEALTH, recordId = 3003L)),
            nowMs = baseMs
        )!!

        assertEquals(3, setOf(first.undoToken, second.undoToken, third.undoToken).size)
        assertEquals(3, setOf(first.notificationId, second.notificationId, third.notificationId).size)
        assertEquals(3, setOf(first.requestCode, second.requestCode, third.requestCode).size)

        // All IDs stay strictly within dedicated Undo ranges (5000..5999 and 50000..50999)
        listOf(first, second, third).forEach { e ->
            assertTrue(e.notificationId in 5000..5999)
            assertTrue(e.requestCode in 50000..50999)
        }

        // Claiming first entry leaves second and third intact and independently claimable
        assertTrue(registry.tryClaimUndo(first.undoToken, baseMs + 1_000L) is UndoRegistry.ClaimResult.Claimed)
        assertEquals(UndoStatus.PENDING, registry.findByToken(second.undoToken, baseMs + 1_000L)?.status)
        assertEquals(UndoStatus.PENDING, registry.findByToken(third.undoToken, baseMs + 1_000L)?.status)
        assertTrue(registry.tryClaimUndo(third.undoToken, baseMs + 1_500L) is UndoRegistry.ClaimResult.Claimed)
    }

    @Test
    fun enforcesMaxEntriesCap() {
        val storage = FakeUndoStorage()
        val registry = UndoRegistry(storage)

        val registered = (1..25).map { idx ->
            registry.register(
                source = UndoSource.WIDGET_BUTTON,
                summary = "기록 $idx",
                targets = listOf(UndoTarget(domain = UndoDomain.MEAL, recordId = 4000L + idx)),
                nowMs = baseMs + idx * 100L
            )!!
        }

        val entries = registry.listEntries(baseMs + 3_000L)
        assertEquals(UndoRegistry.MAX_ENTRIES, entries.size)
        // Oldest 5 entries dropped; newest 20 retained
        assertNull(registry.findByToken(registered.first().undoToken, baseMs + 3_000L))
        assertNotNull(registry.findByToken(registered.last().undoToken, baseMs + 3_000L))
    }

    @Test
    fun releaseClaimToPending_allowsRetryOnlyBeforeExpiry() {
        val storage = FakeUndoStorage()
        val registry = UndoRegistry(storage)

        val entry = registry.register(
            source = UndoSource.WIDGET_BUTTON,
            summary = "식사",
            targets = listOf(UndoTarget(domain = UndoDomain.MEAL, recordId = 5001L)),
            nowMs = baseMs
        )!!

        assertTrue(registry.tryClaimUndo(entry.undoToken, baseMs + 2_000L) is UndoRegistry.ClaimResult.Claimed)
        // Transient error at +3s -> reverted to PENDING so user can retry
        assertTrue(registry.releaseClaimToPending(entry.undoToken, baseMs + 3_000L))
        assertTrue(registry.tryClaimUndo(entry.undoToken, baseMs + 4_000L) is UndoRegistry.ClaimResult.Claimed)
        // Transient error after expiry (+10s) -> transitions to EXPIRED
        assertFalse(registry.releaseClaimToPending(entry.undoToken, baseMs + 10_000L))
        assertTrue(registry.tryClaimUndo(entry.undoToken, baseMs + 10_100L) is UndoRegistry.ClaimResult.Expired)
    }

    @Test
    fun staleProcessingEntryAfterProcessDeath_expiresAndIsPrunedWithoutHoggingCapacity() {
        val storage = FakeUndoStorage()
        val registry = UndoRegistry(storage)

        val stuckEntry = registry.register(
            source = UndoSource.WIDGET_BUTTON,
            summary = "식사 (21:00)",
            targets = listOf(UndoTarget(domain = UndoDomain.MEAL, recordId = 6001L)),
            nowMs = baseMs
        )!!

        // Claim enters PROCESSING, then process is killed before markUndone/releaseClaim runs
        assertTrue(registry.tryClaimUndo(stuckEntry.undoToken, baseMs + 2_000L) is UndoRegistry.ClaimResult.Claimed)

        val restarted = UndoRegistry(storage)
        // Within PROCESSING_GRACE_MS, still treated as in-flight AlreadyHandled
        val withinGrace = restarted.tryClaimUndo(
            stuckEntry.undoToken,
            stuckEntry.expiresAtMs + UndoRegistry.PROCESSING_GRACE_MS
        )
        assertTrue(withinGrace is UndoRegistry.ClaimResult.AlreadyHandled)

        // Past expiresAtMs + PROCESSING_GRACE_MS, normalized to EXPIRED
        val afterGraceMs = stuckEntry.expiresAtMs + UndoRegistry.PROCESSING_GRACE_MS + 1L
        val normalized = restarted.findByToken(stuckEntry.undoToken, afterGraceMs)
        assertNotNull(normalized)
        assertEquals(UndoStatus.EXPIRED, normalized!!.status)
        assertTrue(restarted.tryClaimUndo(stuckEntry.undoToken, afterGraceMs + 100L) is UndoRegistry.ClaimResult.Expired)

        // Past RETENTION_MS, the expired stuck entry is pruned and never occupies MAX_ENTRIES slots
        val afterRetentionMs = baseMs + UndoRegistry.RETENTION_MS + 1_000L
        assertNull(restarted.findByToken(stuckEntry.undoToken, afterRetentionMs))

        val freshEntries = (1..UndoRegistry.MAX_ENTRIES).map { idx ->
            restarted.register(
                source = UndoSource.WIDGET_BUTTON,
                summary = "신규 $idx",
                targets = listOf(UndoTarget(domain = UndoDomain.MEAL, recordId = 6100L + idx)),
                nowMs = afterRetentionMs + idx * 10L
            )!!
        }
        val listed = restarted.listEntries(afterRetentionMs + 500L)
        assertEquals(UndoRegistry.MAX_ENTRIES, listed.size)
        assertTrue(listed.none { it.undoToken == stuckEntry.undoToken })
        assertEquals(freshEntries.first().undoToken, listed.first().undoToken)
        assertEquals(freshEntries.last().undoToken, listed.last().undoToken)
    }

    @Test
    fun latestActivePending_returnsMostRecentPendingAndFallsBackWhenUndoneOrExpired() {
        val storage = FakeUndoStorage()
        val registry = UndoRegistry(storage)

        assertNull(registry.latestActivePending(baseMs))

        val first = registry.register(
            source = UndoSource.WIDGET_BUTTON,
            summary = "식사 (23:00)",
            targets = listOf(UndoTarget(domain = UndoDomain.MEAL, recordId = 6201L)),
            nowMs = baseMs
        )!!
        val second = registry.register(
            source = UndoSource.WIDGET_BUTTON,
            summary = "영양제 (23:00)",
            targets = listOf(UndoTarget(domain = UndoDomain.MEAL, recordId = 6202L)),
            nowMs = baseMs + 2_000L
        )!!

        // Most recent active pending entry is shown first on the widget Undo bar
        assertEquals(second.undoToken, registry.latestActivePending(baseMs + 3_000L)?.undoToken)

        // Undoing the second entry falls back to the still-active first entry
        assertTrue(registry.tryClaimUndo(second.undoToken, baseMs + 3_500L) is UndoRegistry.ClaimResult.Claimed)
        assertTrue(registry.markUndone(second.undoToken, baseMs + 3_600L))
        assertEquals(first.undoToken, registry.latestActivePending(baseMs + 4_000L)?.undoToken)

        // After the first entry expires, no active pending entry remains
        assertNull(registry.latestActivePending(baseMs + UndoRegistry.UNDO_TIMEOUT_MS + 1L))
    }

    @Test
    fun parsesVoiceUndoPayloadJsonWithMultipleDomains() {
        val json = """
            {
              "summary": "우유 외 1건",
              "targets": [
                { "domain": "meal", "recordId": 7001, "eventId": 7011 },
                { "domain": "health", "recordId": 7002, "eventId": 7012 },
                { "domain": "unsupported_future", "recordId": 7003 }
              ]
            }
        """.trimIndent()

        val payload = UndoJsonCodec.parseVoiceUndoPayload(json)
        assertNotNull(payload)
        payload!!
        assertEquals("우유 외 1건", payload.summary)
        assertEquals("", payload.detail)
        assertEquals(2, payload.targets.size)
        assertEquals(UndoDomain.MEAL, payload.targets[0].domain)
        assertEquals(7001L, payload.targets[0].recordId)
        assertEquals(7011L, payload.targets[0].eventId)
        assertEquals(UndoDomain.HEALTH, payload.targets[1].domain)
        assertEquals(7002L, payload.targets[1].recordId)

        val timedJson = """
            {
              "summary": "오전 8:30 우유 외 1건",
              "detail": "오전 8:30 우유 · 오전 9:00 수면 시작",
              "targets": [
                { "domain": "meal", "recordId": 7101, "eventId": 7111 },
                { "domain": "sleep_start", "recordId": 7102, "eventId": 7112 }
              ]
            }
        """.trimIndent()
        val timedPayload = UndoJsonCodec.parseVoiceUndoPayload(timedJson)
        assertNotNull(timedPayload)
        timedPayload!!
        assertEquals("오전 8:30 우유 외 1건", timedPayload.summary)
        assertEquals("오전 8:30 우유 · 오전 9:00 수면 시작", timedPayload.detail)
        assertEquals(2, timedPayload.targets.size)

        val nullDetailPayload = UndoJsonCodec.parseVoiceUndoPayload(
            """{"summary":"오전 8:30 식사","detail":null,"targets":[{"domain":"meal","recordId":7103}]}"""
        )
        assertNotNull(nullDetailPayload)
        assertEquals("", nullDetailPayload!!.detail)

        assertNull(UndoJsonCodec.parseVoiceUndoPayload(""))
        assertNull(UndoJsonCodec.parseVoiceUndoPayload("not-json"))
        assertNull(UndoJsonCodec.parseVoiceUndoPayload("""{"summary":"일정","targets":[]}"""))
    }

    @Test
    fun rollbackComputation_deletesExactRecordIdOnlyAndProtectsConcurrentFamilyRecords() {
        val initialState = CareBoardState(
            mealLogs = listOf(
                MealLog(id = 200L, category = "영양제", timeStr = "오후 9:06", dateKey = "2026-12-23", who = "엄마"),
                MealLog(id = 100L, category = "식사", timeStr = "오후 9:05", dateKey = "2026-12-23", who = "아빠")
            ),
            lastEvent = CareEvent(id = 200L, type = "meal", title = "🌿 지호 영양제", who = "엄마")
        )

        val result = FirestoreRepository.computeUndoRollback(
            current = initialState,
            targets = listOf(UndoTarget(domain = UndoDomain.MEAL, recordId = 100L)),
            todayKey = "2026-12-23"
        )

        assertEquals(1, result.rolledBackCount)
        assertEquals(0, result.skippedCount)
        assertEquals(1, result.nextState.mealLogs.size)
        assertEquals(200L, result.nextState.mealLogs.first().id)
        // Other family member's newer lastEvent (id=200) must NOT be cleared
        assertNotNull(result.nextState.lastEvent)
        assertEquals(200L, result.nextState.lastEvent!!.id)
    }

    @Test
    fun rollbackComputation_protectsSleepStateTransitionsWhenModifiedConcurrently() {
        // Case 1: Sleep start rolled back safely when startTime matches
        val sleepingState = CareBoardState(
            sleepState = SleepState(isSleeping = true, startTime = 9000L, startStr = "오후 9:00"),
            lastEvent = CareEvent(id = 9000L, type = "sleep")
        )
        val undoneStart = FirestoreRepository.computeUndoRollback(
            current = sleepingState,
            targets = listOf(
                UndoTarget(
                    domain = UndoDomain.SLEEP_START,
                    recordId = 9000L,
                    prevSleepState = SleepState(isSleeping = false, startTime = null, startStr = "")
                )
            ),
            todayKey = "2026-12-23"
        )
        assertEquals(1, undoneStart.rolledBackCount)
        assertFalse(undoneStart.nextState.sleepState.isSleeping)
        assertNull(undoneStart.nextState.lastEvent)

        // Case 2: Another device already ended sleep -> SLEEP_START rollback must skip safely
        val alreadyAwakeState = CareBoardState(
            sleepState = SleepState(isSleeping = false, startTime = null, startStr = "")
        )
        val skippedStart = FirestoreRepository.computeUndoRollback(
            current = alreadyAwakeState,
            targets = listOf(UndoTarget(domain = UndoDomain.SLEEP_START, recordId = 9000L)),
            todayKey = "2026-12-23"
        )
        assertEquals(0, skippedStart.rolledBackCount)
        assertEquals(1, skippedStart.skippedCount)

        // Case 3: SLEEP_END rollback deletes matching sleepLog and restores active sleep
        val endedState = CareBoardState(
            sleepState = SleepState(isSleeping = false, startTime = null, startStr = ""),
            sleepLogs = listOf(
                SleepLog(
                    id = 9500L,
                    startTime = 9000L,
                    endTime = 9500L,
                    startStr = "오후 9:00",
                    endStr = "오후 9:08",
                    durationMs = 500L,
                    dateKey = "2026-12-23"
                )
            )
        )
        val undoneEnd = FirestoreRepository.computeUndoRollback(
            current = endedState,
            targets = listOf(
                UndoTarget(
                    domain = UndoDomain.SLEEP_END,
                    recordId = 9500L,
                    prevSleepState = SleepState(isSleeping = true, startTime = 9000L, startStr = "오후 9:00")
                )
            ),
            todayKey = "2026-12-23"
        )
        assertEquals(1, undoneEnd.rolledBackCount)
        assertTrue(undoneEnd.nextState.sleepLogs.isEmpty())
        assertTrue(undoneEnd.nextState.sleepState.isSleeping)
        assertEquals(9000L, undoneEnd.nextState.sleepState.startTime)

        // Case 4: Another device started a NEW sleep -> SLEEP_END rollback must skip safely
        val newSleepStarted = endedState.copy(
            sleepState = SleepState(isSleeping = true, startTime = 9999L, startStr = "오후 9:15")
        )
        val skippedEnd = FirestoreRepository.computeUndoRollback(
            current = newSleepStarted,
            targets = listOf(UndoTarget(domain = UndoDomain.SLEEP_END, recordId = 9500L)),
            todayKey = "2026-12-23"
        )
        assertEquals(0, skippedEnd.rolledBackCount)
        assertEquals(1, skippedEnd.skippedCount)
        assertEquals(1, skippedEnd.nextState.sleepLogs.size)
        assertEquals(9999L, skippedEnd.nextState.sleepState.startTime)
    }

    @Test
    fun rollbackComputation_supportsMultiDomainVoiceBatchAndDaycareRecalc() {
        val state = CareBoardState(
            isAtDaycare = true,
            currentStatus = "🎒 어린이집 등원 완료",
            mealLogs = listOf(MealLog(id = 8001L, category = "우유", dateKey = "2026-12-23")),
            healthLogs = listOf(HealthLog(id = 8002L, type = "bowel", subtype = "대변", dateKey = "2026-12-23")),
            logs = listOf(ActionLog(id = 8003L, text = "🎒 어린이집 등원 완료", who = "아빠", time = "오전 9:00", dateKey = "2026-12-23"))
        )
        val checklist = listOf(
            mapOf<String, Any?>("id" to 8004L, "text" to "기저귀 챙기기", "done" to false),
            mapOf<String, Any?>("id" to 8005L, "text" to "물통", "done" to false)
        )

        val result = FirestoreRepository.computeUndoRollback(
            current = state,
            rawChecklist = checklist,
            targets = listOf(
                UndoTarget(domain = UndoDomain.MEAL, recordId = 8001L),
                UndoTarget(domain = UndoDomain.HEALTH, recordId = 8002L),
                UndoTarget(domain = UndoDomain.DAYCARE, recordId = 8003L),
                UndoTarget(domain = UndoDomain.CHECKLIST, recordId = 8004L)
            ),
            todayKey = "2026-12-23"
        )

        assertEquals(4, result.rolledBackCount)
        assertEquals(0, result.skippedCount)
        assertTrue(result.nextState.mealLogs.isEmpty())
        assertTrue(result.nextState.healthLogs.isEmpty())
        assertTrue(result.nextState.logs.isEmpty())
        assertFalse(result.nextState.isAtDaycare)
        assertEquals("아직 오늘 기록이 없어요", result.nextState.currentStatus)
        assertEquals(1, result.nextChecklist.size)
        assertEquals(8005L, (result.nextChecklist.first()["id"] as Number).toLong())
        assertNotEquals(state.currentStatus, result.nextState.currentStatus)
    }
}
