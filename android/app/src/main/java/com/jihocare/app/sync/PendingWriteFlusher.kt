package com.jihocare.app.sync

import android.content.Context
import android.util.Log
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.data.NetworkUtils
import com.jihocare.app.data.PendingCareWrite
import com.jihocare.app.data.PendingWriteQueue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout

object PendingWriteFlusher {
    private const val TAG = "PendingWriteFlusher"
    private const val PER_WRITE_TIMEOUT_MS = 10_000L
    private val flushMutex = Mutex()
    @Volatile
    private var flushing: Boolean = false

    data class FlushResult(
        val sentCount: Int,
        val remainingCount: Int,
        val failedError: Exception? = null
    )

    fun isFlushing(): Boolean = flushing || flushMutex.isLocked

    /**
     * Waits until any in-flight [flushAll] completes and releases [flushMutex],
     * preventing Undo rollback from racing with a mid-flight offline queue dispatch.
     */
    suspend fun awaitIdle() {
        flushMutex.withLock {
            // Barrier: ensures any in-flight dispatchWrite has finished before returning
        }
    }

    suspend fun flushAll(context: Context): FlushResult = flushMutex.withLock {
        flushing = true
        try {
            val appContext = context.applicationContext
            val prefs = CarePrefs(appContext)
            prefs.pruneExpiredPendingWrites()

            val initialQueue = prefs.loadPendingWrites()
            if (initialQueue.isEmpty()) {
                return@withLock FlushResult(sentCount = 0, remainingCount = 0)
            }
            if (!NetworkUtils.isOnline(appContext)) {
                return@withLock FlushResult(sentCount = 0, remainingCount = initialQueue.size)
            }

            var sentCount = 0
            for (write in initialQueue) {
                // Re-check live queue right before dispatch in case Undo removed this item
                if (!prefs.containsPendingWrite(write.clientEventId)) {
                    continue
                }
                try {
                    val handled = withTimeout(PER_WRITE_TIMEOUT_MS) {
                        dispatchWrite(appContext, write)
                    }
                    if (handled) {
                        prefs.removePendingWrite(write.clientEventId)
                        sentCount++
                    } else {
                        Log.w(TAG, "Removing unrecognized pending write actionType=${write.actionType}")
                        prefs.removePendingWrite(write.clientEventId)
                    }
                } catch (e: TimeoutCancellationException) {
                    Log.w(TAG, "Pending write timed out: id=${write.clientEventId}, type=${write.actionType}", e)
                    return@withLock FlushResult(
                        sentCount = sentCount,
                        remainingCount = prefs.loadPendingWrites().size,
                        failedError = e
                    )
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    Log.e(TAG, "Pending write failed: id=${write.clientEventId}, type=${write.actionType}", e)
                    return@withLock FlushResult(
                        sentCount = sentCount,
                        remainingCount = prefs.loadPendingWrites().size,
                        failedError = e
                    )
                }
            }

            FlushResult(
                sentCount = sentCount,
                remainingCount = prefs.loadPendingWrites().size
            )
        } finally {
            flushing = false
        }
    }

    private suspend fun dispatchWrite(context: Context, write: PendingCareWrite): Boolean {
        return when (write.actionType) {
            PendingWriteQueue.TYPE_MEAL -> {
                FirestoreRepository.recordMeal(
                    context = context,
                    category = write.primaryValue,
                    icon = write.icon,
                    role = write.who,
                    note = write.note,
                    eventId = write.clientEventId,
                    timeMs = write.timeMs,
                    timeStr = write.timeStr,
                    dateKey = write.dateKey
                )
                true
            }
            PendingWriteQueue.TYPE_BOWEL -> {
                FirestoreRepository.recordBowel(
                    context = context,
                    subtype = write.primaryValue,
                    icon = write.icon,
                    role = write.who,
                    note = write.note,
                    eventId = write.clientEventId,
                    timeMs = write.timeMs,
                    timeStr = write.timeStr,
                    dateKey = write.dateKey
                )
                true
            }
            PendingWriteQueue.TYPE_CONDITION -> {
                FirestoreRepository.recordCondition(
                    context = context,
                    tag = write.primaryValue,
                    icon = write.icon,
                    role = write.who,
                    note = write.note,
                    eventId = write.clientEventId,
                    timeMs = write.timeMs,
                    timeStr = write.timeStr,
                    dateKey = write.dateKey
                )
                true
            }
            PendingWriteQueue.TYPE_FEVER_MED -> {
                FirestoreRepository.recordFeverMed(
                    context = context,
                    medGroup = write.primaryValue,
                    role = write.who,
                    dose = write.dose,
                    note = write.note,
                    eventId = write.clientEventId,
                    timeMs = write.timeMs,
                    timeStr = write.timeStr,
                    dateKey = write.dateKey
                )
                true
            }
            PendingWriteQueue.TYPE_SLEEP_START -> {
                FirestoreRepository.applySleepIntent(
                    context = context,
                    isStart = true,
                    role = write.who,
                    eventId = write.clientEventId,
                    timeMs = write.timeMs,
                    timeStr = write.timeStr,
                    dateKey = write.dateKey
                )
                true
            }
            PendingWriteQueue.TYPE_SLEEP_END -> {
                FirestoreRepository.applySleepIntent(
                    context = context,
                    isStart = false,
                    role = write.who,
                    eventId = write.clientEventId,
                    timeMs = write.timeMs,
                    timeStr = write.timeStr,
                    dateKey = write.dateKey
                )
                true
            }
            else -> false
        }
    }
}
