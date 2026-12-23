package com.jihocare.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PendingWriteQueueTest {

    private val baseMs = 1_766_200_000_000L
    private val hourMs = 60 * 60_000L

    @Test
    fun roundTripsPendingWritesThroughJson() {
        val writes = listOf(
            PendingCareWrite(
                clientEventId = 101L,
                actionType = PendingWriteQueue.TYPE_MEAL,
                primaryValue = "간식·기타",
                icon = "🍪",
                note = "바나나",
                timeMs = baseMs,
                timeStr = "오후 2:10",
                dateKey = "2026-12-20",
                who = "엄마",
                createdAtMs = baseMs
            ),
            PendingCareWrite(
                clientEventId = 102L,
                actionType = PendingWriteQueue.TYPE_FEVER_MED,
                primaryValue = FeverMedCalculator.GROUP_ACETAMINOPHEN,
                icon = "💊",
                dose = "5ml",
                timeMs = baseMs + 60_000L,
                timeStr = "오후 2:11",
                dateKey = "2026-12-20",
                who = "아빠",
                createdAtMs = baseMs + 60_000L
            )
        )

        val json = PendingWriteQueue.toJson(writes)
        val restored = PendingWriteQueue.fromJson(json)
        assertEquals(writes, restored)
        assertTrue(PendingWriteQueue.fromJson("not-json").isEmpty())
    }

    @Test
    fun enforcesMaxQueueSizeAnd24HourTtl() {
        val nowMs = baseMs + 25 * hourMs
        val expired = PendingCareWrite(
            clientEventId = 1L,
            actionType = PendingWriteQueue.TYPE_MEAL,
            primaryValue = "식사",
            icon = "🍚",
            timeMs = baseMs,
            timeStr = "오전 9:00",
            dateKey = "2026-12-19",
            who = "엄마",
            createdAtMs = baseMs // 25h old -> expired
        )
        val freshItems = (2L..35L).map { id ->
            PendingCareWrite(
                clientEventId = id,
                actionType = PendingWriteQueue.TYPE_MEAL,
                primaryValue = "식사",
                icon = "🍚",
                timeMs = nowMs - (36 - id) * 60_000L,
                timeStr = "오전 10:00",
                dateKey = "2026-12-20",
                who = "아빠",
                createdAtMs = nowMs - (36 - id) * 60_000L
            )
        }

        val pruned = PendingWriteQueue.pruneAndCap(listOf(expired) + freshItems, nowMs)
        assertEquals(PendingWriteQueue.MAX_PENDING_WRITES, pruned.size)
        assertEquals(6L, pruned.first().clientEventId) // drops expired (1) and oldest 4 (2..5)
        assertEquals(35L, pruned.last().clientEventId)
    }

    @Test
    fun appliesAllActionTypesOptimisticallyAndIdempotentlyWithOriginalTime() {
        val today = "2026-12-20"
        val writes = listOf(
            PendingCareWrite(
                clientEventId = 201L,
                actionType = PendingWriteQueue.TYPE_MEAL,
                primaryValue = "간식·기타",
                icon = "🍪",
                timeMs = baseMs,
                timeStr = "오전 10:15",
                dateKey = today,
                who = "엄마"
            ),
            PendingCareWrite(
                clientEventId = 202L,
                actionType = PendingWriteQueue.TYPE_BOWEL,
                primaryValue = "묽은변",
                icon = "⚠️",
                timeMs = baseMs + 60_000L,
                timeStr = "오전 10:16",
                dateKey = today,
                who = "엄마"
            ),
            PendingCareWrite(
                clientEventId = 203L,
                actionType = PendingWriteQueue.TYPE_CONDITION,
                primaryValue = "콧물",
                icon = "🤧",
                timeMs = baseMs + 120_000L,
                timeStr = "오전 10:17",
                dateKey = today,
                who = "엄마"
            ),
            PendingCareWrite(
                clientEventId = 204L,
                actionType = PendingWriteQueue.TYPE_FEVER_MED,
                primaryValue = FeverMedCalculator.GROUP_IBUPROFEN,
                icon = "💊",
                dose = "4ml",
                timeMs = baseMs + 180_000L,
                timeStr = "오전 10:18",
                dateKey = today,
                who = "아빠"
            ),
            PendingCareWrite(
                clientEventId = 205L,
                actionType = PendingWriteQueue.TYPE_SLEEP_START,
                timeMs = baseMs + 240_000L,
                timeStr = "오전 10:19",
                dateKey = today,
                who = "아빠"
            )
        )

        val once = PendingWriteQueue.applyOptimistically(CareBoardState(), writes)
        val twice = PendingWriteQueue.applyOptimistically(once, writes) // idempotency check

        assertEquals(1, twice.mealLogs.size)
        assertEquals("오전 10:15", twice.mealLogs.first().timeStr)
        assertEquals(3, twice.healthLogs.size)
        assertEquals(1, twice.healthLogs.count { it.type == "bowel" && it.subtype == "묽은변" })
        assertEquals(1, twice.healthLogs.count { it.type == "condition" && it.tag == "콧물" })
        assertEquals(1, twice.healthLogs.count { it.type == "fever_med" && it.medName == FeverMedCalculator.NAME_IBUPROFEN })
        assertTrue(twice.sleepState.isSleeping)
        assertEquals(baseMs + 240_000L, twice.sleepState.startTime)
        assertEquals("오전 10:19", twice.sleepState.startStr)

        // Now apply SLEEP_END and verify idempotency
        val endWrite = PendingCareWrite(
            clientEventId = 206L,
            actionType = PendingWriteQueue.TYPE_SLEEP_END,
            timeMs = baseMs + 240_000L + 45 * 60_000L,
            timeStr = "오전 11:04",
            dateKey = today,
            who = "아빠"
        )
        val wokeOnce = PendingWriteQueue.applyOptimistically(twice, listOf(endWrite))
        val wokeTwice = PendingWriteQueue.applyOptimistically(wokeOnce, listOf(endWrite))
        assertFalse(wokeTwice.sleepState.isSleeping)
        assertNull(wokeTwice.sleepState.startTime)
        assertEquals(1, wokeTwice.sleepLogs.size)
        assertEquals(45 * 60_000L, wokeTwice.sleepLogs.first().durationMs)
        assertEquals("오전 11:04", wokeTwice.sleepLogs.first().endStr)
    }

    @Test
    fun removesQueuedWritesByEventIdWithoutAffectingOtherEntries() {
        val writes = listOf(
            PendingCareWrite(
                clientEventId = 301L,
                actionType = PendingWriteQueue.TYPE_MEAL,
                primaryValue = "식사",
                icon = "🍚",
                timeMs = baseMs,
                timeStr = "오후 9:00",
                dateKey = "2026-12-23",
                who = "아빠"
            ),
            PendingCareWrite(
                clientEventId = 302L,
                actionType = PendingWriteQueue.TYPE_MEAL,
                primaryValue = "영양제",
                icon = "🌿",
                timeMs = baseMs + 2_000L,
                timeStr = "오후 9:00",
                dateKey = "2026-12-23",
                who = "아빠"
            )
        )

        val afterSingle = PendingWriteQueue.removeByEventId(writes, 301L)
        assertEquals(1, afterSingle.size)
        assertEquals(302L, afterSingle.first().clientEventId)

        val afterMissing = PendingWriteQueue.removeByEventId(afterSingle, 999L)
        assertEquals(1, afterMissing.size)

        val afterBatch = PendingWriteQueue.removeByEventIds(writes, setOf(301L, 302L))
        assertTrue(afterBatch.isEmpty())
    }
}
