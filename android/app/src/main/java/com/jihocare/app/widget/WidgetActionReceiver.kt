package com.jihocare.app.widget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import android.widget.Toast
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.data.NetworkUtils
import com.jihocare.app.data.PendingCareWrite
import com.jihocare.app.data.PendingWriteQueue
import com.jihocare.app.data.SleepState
import com.jihocare.app.data.TimeUtils
import com.jihocare.app.sync.CareNotificationHelper
import com.jihocare.app.sync.PendingWriteFlusher
import com.jihocare.app.sync.PendingWriteSyncWorker
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout

class WidgetActionReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        val appContext = context.applicationContext
        val prefs = CarePrefs(appContext)

        if (action != ACTION_REFRESH && prefs.isWidgetActionDebounced(action)) {
            Toast.makeText(appContext, "방금 기록되었어요", Toast.LENGTH_SHORT).show()
            return
        }

        val pendingResult = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val toastMsg = if (action == ACTION_REFRESH) {
                    handleRefresh(appContext, prefs)
                } else {
                    handleWriteAction(appContext, prefs, action)
                }

                if (toastMsg != null) {
                    withContext(Dispatchers.Main) {
                        Toast.makeText(appContext, toastMsg, Toast.LENGTH_SHORT).show()
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "Widget action failed: $action", e)
                withContext(Dispatchers.Main) {
                    Toast.makeText(appContext, "기록 저장 실패 (네트워크 확인)", Toast.LENGTH_SHORT).show()
                }
            } finally {
                pendingResult.finish()
            }
        }
    }

    private suspend fun handleRefresh(appContext: Context, prefs: CarePrefs): String {
        if (!NetworkUtils.isOnline(appContext)) {
            return "오프라인 상태예요 · 연결 후 다시 시도해 주세요"
        }
        return try {
            withTimeout(REMOTE_TIMEOUT_MS) {
                PendingWriteFlusher.flushAll(appContext)
                val state = FirestoreRepository.fetchBoardState(appContext)
                prefs.saveCachedState(state)
                val effective = prefs.loadEffectiveState()
                JihoWidgetProvider.updateAllWidgets(appContext, effective)
                CareNotificationHelper.updateSyncNotification(appContext, effective)
            }
            "지호케어 상태 새로고침 완료"
        } catch (e: TimeoutCancellationException) {
            Log.w(TAG, "Widget refresh timed out", e)
            "통신 대기 중 · 잠시 후 다시 시도해 주세요"
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (NetworkUtils.isRetryableNetworkFailure(e)) {
                Log.w(TAG, "Widget refresh timed out or offline", e)
                "통신 대기 중 · 잠시 후 다시 시도해 주세요"
            } else {
                throw e
            }
        }
    }

    private suspend fun handleWriteAction(
        appContext: Context,
        prefs: CarePrefs,
        action: String
    ): String? {
        val role = prefs.myRole
        val eventId = System.currentTimeMillis()
        val timeMs = eventId
        val timeStr = TimeUtils.getTimeStr(timeMs)
        val dateKey = TimeUtils.getTodayKey(timeMs)

        val pendingSpec = buildPendingWrite(
            prefs = prefs,
            action = action,
            role = role,
            eventId = eventId,
            timeMs = timeMs,
            timeStr = timeStr,
            dateKey = dateKey
        ) ?: return null
        val pendingWrite = pendingSpec.write

        if (!NetworkUtils.isOnline(appContext)) {
            return queueOfflineWrite(appContext, prefs, pendingSpec)
        }

        return try {
            val res = withTimeout(REMOTE_TIMEOUT_MS) {
                executeRemoteWrite(appContext, pendingWrite)
            }
            if (res.success) {
                val effective = prefs.loadEffectiveState()
                JihoWidgetProvider.updateAllWidgets(appContext, effective)
                CareNotificationHelper.updateSyncNotification(appContext, effective)
                if (res.mutated) {
                    showUndoNotificationForWrite(
                        appContext = appContext,
                        write = pendingWrite,
                        prevSleepState = res.prevSleepState ?: pendingSpec.prevSleepState
                    )
                }
                res.toastMessage
            } else {
                res.toastMessage.ifBlank { "기록 저장 실패 (다시 시도해 주세요)" }
            }
        } catch (e: TimeoutCancellationException) {
            Log.w(TAG, "Widget write timed out; deferring to offline queue: $action", e)
            queueOfflineWrite(appContext, prefs, pendingSpec)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (NetworkUtils.isRetryableNetworkFailure(e)) {
                Log.w(TAG, "Widget write deferred to offline queue: $action", e)
                queueOfflineWrite(appContext, prefs, pendingSpec)
            } else {
                throw e
            }
        }
    }

    private data class PendingWriteSpec(
        val write: PendingCareWrite,
        val prevSleepState: SleepState? = null
    )

    private fun buildPendingWrite(
        prefs: CarePrefs,
        action: String,
        role: String,
        eventId: Long,
        timeMs: Long,
        timeStr: String,
        dateKey: String
    ): PendingWriteSpec? = when (action) {
        ACTION_TOGGLE_SLEEP -> {
            val currentSleep = prefs.loadEffectiveState().sleepState
            PendingWriteSpec(
                write = PendingCareWrite(
                    clientEventId = eventId,
                    actionType = if (currentSleep.isSleeping) PendingWriteQueue.TYPE_SLEEP_END else PendingWriteQueue.TYPE_SLEEP_START,
                    timeMs = timeMs,
                    timeStr = timeStr,
                    dateKey = dateKey,
                    who = role
                ),
                prevSleepState = currentSleep
            )
        }
        ACTION_RECORD_MEAL -> PendingWriteSpec(
            PendingCareWrite(
                clientEventId = eventId,
                actionType = PendingWriteQueue.TYPE_MEAL,
                primaryValue = "식사",
                icon = "🍚",
                timeMs = timeMs,
                timeStr = timeStr,
                dateKey = dateKey,
                who = role
            )
        )
        ACTION_RECORD_SNACK -> PendingWriteSpec(
            PendingCareWrite(
                clientEventId = eventId,
                actionType = PendingWriteQueue.TYPE_MEAL,
                primaryValue = "간식·기타",
                icon = "🍪",
                timeMs = timeMs,
                timeStr = timeStr,
                dateKey = dateKey,
                who = role
            )
        )
        ACTION_RECORD_MILK -> PendingWriteSpec(
            PendingCareWrite(
                clientEventId = eventId,
                actionType = PendingWriteQueue.TYPE_MEAL,
                primaryValue = "우유",
                icon = "🍼",
                timeMs = timeMs,
                timeStr = timeStr,
                dateKey = dateKey,
                who = role
            )
        )
        ACTION_RECORD_SUPPLEMENT -> PendingWriteSpec(
            PendingCareWrite(
                clientEventId = eventId,
                actionType = PendingWriteQueue.TYPE_MEAL,
                primaryValue = "영양제",
                icon = "🌿",
                timeMs = timeMs,
                timeStr = timeStr,
                dateKey = dateKey,
                who = role
            )
        )
        ACTION_RECORD_BOWEL_STOOL -> PendingWriteSpec(
            PendingCareWrite(
                clientEventId = eventId,
                actionType = PendingWriteQueue.TYPE_BOWEL,
                primaryValue = "대변",
                icon = "💩",
                timeMs = timeMs,
                timeStr = timeStr,
                dateKey = dateKey,
                who = role
            )
        )
        ACTION_RECORD_BOWEL_URINE -> PendingWriteSpec(
            PendingCareWrite(
                clientEventId = eventId,
                actionType = PendingWriteQueue.TYPE_BOWEL,
                primaryValue = "소변",
                icon = "💧",
                timeMs = timeMs,
                timeStr = timeStr,
                dateKey = dateKey,
                who = role
            )
        )
        ACTION_RECORD_BOWEL_LOOSE -> PendingWriteSpec(
            PendingCareWrite(
                clientEventId = eventId,
                actionType = PendingWriteQueue.TYPE_BOWEL,
                primaryValue = "묽은변",
                icon = "⚠️",
                timeMs = timeMs,
                timeStr = timeStr,
                dateKey = dateKey,
                who = role
            )
        )
        else -> null
    }

    private suspend fun executeRemoteWrite(
        appContext: Context,
        write: PendingCareWrite
    ): FirestoreRepository.ActionResult = when (write.actionType) {
        PendingWriteQueue.TYPE_SLEEP_START -> FirestoreRepository.applySleepIntent(
            context = appContext,
            isStart = true,
            role = write.who,
            eventId = write.clientEventId,
            timeMs = write.timeMs,
            timeStr = write.timeStr,
            dateKey = write.dateKey
        )
        PendingWriteQueue.TYPE_SLEEP_END -> FirestoreRepository.applySleepIntent(
            context = appContext,
            isStart = false,
            role = write.who,
            eventId = write.clientEventId,
            timeMs = write.timeMs,
            timeStr = write.timeStr,
            dateKey = write.dateKey
        )
        PendingWriteQueue.TYPE_MEAL -> FirestoreRepository.recordMeal(
            context = appContext,
            category = write.primaryValue,
            icon = write.icon,
            role = write.who,
            note = write.note,
            eventId = write.clientEventId,
            timeMs = write.timeMs,
            timeStr = write.timeStr,
            dateKey = write.dateKey
        )
        PendingWriteQueue.TYPE_BOWEL -> FirestoreRepository.recordBowel(
            context = appContext,
            subtype = write.primaryValue,
            icon = write.icon,
            role = write.who,
            note = write.note,
            eventId = write.clientEventId,
            timeMs = write.timeMs,
            timeStr = write.timeStr,
            dateKey = write.dateKey
        )
        else -> FirestoreRepository.ActionResult(false, "지원하지 않는 위젯 동작이에요")
    }

    private fun queueOfflineWrite(
        appContext: Context,
        prefs: CarePrefs,
        spec: PendingWriteSpec
    ): String {
        val write = spec.write
        prefs.enqueuePendingWrite(write)
        val optimistic = prefs.loadEffectiveState()
        JihoWidgetProvider.updateAllWidgets(appContext, optimistic)
        CareNotificationHelper.updateSyncNotification(appContext, optimistic)
        PendingWriteSyncWorker.enqueue(appContext)
        showUndoNotificationForWrite(appContext, write, spec.prevSleepState)
        return OFFLINE_QUEUED_MESSAGE
    }

    private fun showUndoNotificationForWrite(
        appContext: Context,
        write: PendingCareWrite,
        prevSleepState: SleepState?
    ) {
        val target = buildUndoTarget(write, prevSleepState) ?: return
        val summary = buildUndoSummary(write)
        WidgetUndoNotificationHelper.showUndoNotification(
            context = appContext,
            source = UndoSource.WIDGET_BUTTON,
            summary = summary,
            targets = listOf(target)
        )
    }

    private fun buildUndoTarget(
        write: PendingCareWrite,
        prevSleepState: SleepState?
    ): UndoTarget? = when (write.actionType) {
        PendingWriteQueue.TYPE_SLEEP_START -> UndoTarget(
            domain = UndoDomain.SLEEP_START,
            recordId = write.timeMs,
            prevSleepState = prevSleepState ?: SleepState(),
            eventId = write.clientEventId
        )
        PendingWriteQueue.TYPE_SLEEP_END -> UndoTarget(
            domain = UndoDomain.SLEEP_END,
            recordId = write.clientEventId,
            prevSleepState = prevSleepState,
            eventId = write.clientEventId
        )
        PendingWriteQueue.TYPE_MEAL -> UndoTarget(
            domain = UndoDomain.MEAL,
            recordId = write.clientEventId,
            eventId = write.clientEventId
        )
        PendingWriteQueue.TYPE_BOWEL -> UndoTarget(
            domain = UndoDomain.HEALTH,
            recordId = write.clientEventId,
            eventId = write.clientEventId
        )
        else -> null
    }

    private fun buildUndoSummary(write: PendingCareWrite): String {
        val compactTime = TimeUtils.toCompact24Hour(write.timeStr)
        val label = when (write.actionType) {
            PendingWriteQueue.TYPE_SLEEP_START -> "수면 시작"
            PendingWriteQueue.TYPE_SLEEP_END -> "기상"
            else -> write.primaryValue.ifBlank { "돌봄" }
        }
        return if (compactTime.isNotBlank()) "$label ($compactTime)" else label
    }

    companion object {
        private const val TAG = "WidgetActionReceiver"
        private const val REMOTE_TIMEOUT_MS = 6_500L
        const val OFFLINE_QUEUED_MESSAGE = "통신 대기 중 · 연결되면 자동 저장돼요"
        const val ACTION_REFRESH = "com.jihocare.app.widget.ACTION_REFRESH"
        const val ACTION_TOGGLE_SLEEP = "com.jihocare.app.widget.ACTION_TOGGLE_SLEEP"
        const val ACTION_RECORD_MEAL = "com.jihocare.app.widget.ACTION_RECORD_MEAL"
        const val ACTION_RECORD_SUPPLEMENT = "com.jihocare.app.widget.ACTION_RECORD_SUPPLEMENT"
        // Legacy 5x5 direct widget actions kept for backward compatibility during in-place APK upgrades
        const val ACTION_RECORD_SNACK = "com.jihocare.app.widget.ACTION_RECORD_SNACK"
        const val ACTION_RECORD_MILK = "com.jihocare.app.widget.ACTION_RECORD_MILK"
        const val ACTION_RECORD_BOWEL_STOOL = "com.jihocare.app.widget.ACTION_RECORD_BOWEL_STOOL"
        const val ACTION_RECORD_BOWEL_URINE = "com.jihocare.app.widget.ACTION_RECORD_BOWEL_URINE"
        const val ACTION_RECORD_BOWEL_LOOSE = "com.jihocare.app.widget.ACTION_RECORD_BOWEL_LOOSE"
    }
}
