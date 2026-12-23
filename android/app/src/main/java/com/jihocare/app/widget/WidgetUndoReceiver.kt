package com.jihocare.app.widget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import android.widget.Toast
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.data.NetworkUtils
import com.jihocare.app.sync.CareNotificationHelper
import com.jihocare.app.sync.PendingWriteFlusher
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout

class WidgetUndoReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != ACTION_UNDO_RECORD) return

        val appContext = context.applicationContext
        val undoToken = intent.getStringExtra(EXTRA_UNDO_TOKEN)?.trim().orEmpty()
        val extraNotiId = intent.getIntExtra(EXTRA_NOTIFICATION_ID, -1)

        if (undoToken.isEmpty()) {
            if (extraNotiId >= 0) {
                WidgetUndoNotificationHelper.cancelNotification(appContext, extraNotiId)
            }
            return
        }

        val pendingResult = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                handleUndo(appContext, undoToken, extraNotiId)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e(TAG, "Unexpected error while handling undo token=$undoToken", e)
                if (extraNotiId >= 0) {
                    WidgetUndoNotificationHelper.cancelNotification(appContext, extraNotiId)
                }
                showToast(appContext, "되돌리기에 실패했어요 · 앱에서 직접 확인해 주세요")
            } finally {
                pendingResult.finish()
            }
        }
    }

    private suspend fun handleUndo(
        appContext: Context,
        undoToken: String,
        extraNotiId: Int
    ) {
        val registry = UndoRegistry(appContext)
        val nowMs = System.currentTimeMillis()

        when (val claim = registry.tryClaimUndo(undoToken, nowMs)) {
            is UndoRegistry.ClaimResult.NotFound -> {
                if (extraNotiId >= 0) {
                    WidgetUndoNotificationHelper.cancelNotification(appContext, extraNotiId)
                }
                JihoWidgetProvider.updateAllWidgets(appContext)
                return
            }
            is UndoRegistry.ClaimResult.AlreadyHandled -> {
                WidgetUndoNotificationHelper.cancelNotification(appContext, claim.entry.notificationId)
                JihoWidgetProvider.updateAllWidgets(appContext)
                return
            }
            is UndoRegistry.ClaimResult.Expired -> {
                WidgetUndoNotificationHelper.cancelNotification(appContext, claim.entry.notificationId)
                JihoWidgetProvider.updateAllWidgets(appContext)
                showToast(appContext, "되돌리기 시간이 지났어요")
                return
            }
            is UndoRegistry.ClaimResult.Claimed -> {
                executeRollback(appContext, registry, claim.entry)
            }
        }
    }

    private suspend fun executeRollback(
        appContext: Context,
        registry: UndoRegistry,
        entry: UndoEntry
    ) {
        val prefs = CarePrefs(appContext)
        val targetEventIds = buildSet {
            entry.targets.forEach { target ->
                if (target.recordId > 0L) add(target.recordId)
                if (target.eventId > 0L) add(target.eventId)
            }
        }

        // Step A: Remove any unsent offline-queued items first so PendingWriteFlusher skips them
        val flushingBeforeRemove = PendingWriteFlusher.isFlushing()
        val removedFromQueueCount = prefs.removePendingWrites(targetEventIds)
        val wasFlushing = flushingBeforeRemove || PendingWriteFlusher.isFlushing()
        val isOnline = NetworkUtils.isOnline(appContext)

        if (!isOnline && !wasFlushing) {
            if (removedFromQueueCount > 0) {
                registry.markUndone(entry.undoToken)
                prefs.clearWidgetActionDebounce()
                refreshUiImmediately(appContext, prefs)
                WidgetUndoNotificationHelper.cancelNotification(appContext, entry.notificationId)
                showToast(appContext, "↩️ 기록을 되돌렸어요")
            } else {
                val canRetry = registry.releaseClaimToPending(entry.undoToken)
                if (!canRetry) {
                    WidgetUndoNotificationHelper.cancelNotification(appContext, entry.notificationId)
                }
                showToast(appContext, "오프라인 상태라 되돌릴 수 없어요 · 앱에서 확인해 주세요")
            }
            return
        }

        // Step B: Wait for any in-flight queue flush, then execute online Firestore rollback
        try {
            val remoteResult = withTimeout(REMOTE_TIMEOUT_MS) {
                PendingWriteFlusher.awaitIdle()
                if (!NetworkUtils.isOnline(appContext)) {
                    return@withTimeout null
                }
                FirestoreRepository.rollbackUndoTargets(appContext, entry.targets)
            }

            if (remoteResult == null) {
                // Went offline while waiting for flush barrier
                handleTransientFailure(
                    appContext = appContext,
                    prefs = prefs,
                    registry = registry,
                    entry = entry,
                    removedFromQueueCount = removedFromQueueCount,
                    wasFlushing = wasFlushing
                )
                return
            }

            registry.markUndone(entry.undoToken)
            prefs.clearWidgetActionDebounce()
            refreshUiImmediately(appContext, prefs)
            WidgetUndoNotificationHelper.cancelNotification(appContext, entry.notificationId)

            val toastMsg = when {
                remoteResult.rolledBackCount > 0 && remoteResult.skippedCount > 0 ->
                    "↩️ 변경되지 않은 기록만 되돌렸어요"
                remoteResult.rolledBackCount > 0 || removedFromQueueCount > 0 ->
                    "↩️ 기록을 되돌렸어요"
                else ->
                    "이미 변경되었거나 삭제된 기록이에요"
            }
            showToast(appContext, toastMsg)
        } catch (e: TimeoutCancellationException) {
            Log.w(TAG, "Firestore undo rollback timed out for token=${entry.undoToken}", e)
            handleTransientFailure(appContext, prefs, registry, entry, removedFromQueueCount, wasFlushing)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (NetworkUtils.isRetryableNetworkFailure(e)) {
                Log.w(TAG, "Firestore undo rollback retryable failure for token=${entry.undoToken}", e)
                handleTransientFailure(appContext, prefs, registry, entry, removedFromQueueCount, wasFlushing)
            } else {
                Log.e(TAG, "Firestore undo rollback failed for token=${entry.undoToken}", e)
                registry.markExpired(entry.undoToken)
                if (removedFromQueueCount > 0) {
                    refreshUiImmediately(appContext, prefs)
                }
                WidgetUndoNotificationHelper.cancelNotification(appContext, entry.notificationId)
                showToast(appContext, "되돌리기에 실패했어요 · 앱에서 직접 확인해 주세요")
            }
        }
    }

    private suspend fun handleTransientFailure(
        appContext: Context,
        prefs: CarePrefs,
        registry: UndoRegistry,
        entry: UndoEntry,
        removedFromQueueCount: Int,
        wasFlushing: Boolean
    ) {
        if (removedFromQueueCount > 0 && !wasFlushing) {
            // Item was removed from local offline queue while no flush was running and network is unreachable
            registry.markUndone(entry.undoToken)
            prefs.clearWidgetActionDebounce()
            refreshUiImmediately(appContext, prefs)
            WidgetUndoNotificationHelper.cancelNotification(appContext, entry.notificationId)
            showToast(appContext, "↩️ 기록을 되돌렸어요")
            return
        }

        val canRetry = registry.releaseClaimToPending(entry.undoToken)
        if (canRetry) {
            showToast(appContext, "네트워크 지연으로 되돌리지 못했어요 · 다시 눌러 주세요")
        } else {
            WidgetUndoNotificationHelper.cancelNotification(appContext, entry.notificationId)
            showToast(appContext, "되돌리기에 실패했어요 · 앱에서 직접 확인해 주세요")
        }
    }

    private fun refreshUiImmediately(appContext: Context, prefs: CarePrefs) {
        val effective = prefs.loadEffectiveState()
        JihoWidgetProvider.updateAllWidgets(appContext, effective)
        CareNotificationHelper.updateSyncNotification(appContext, effective)
    }

    private suspend fun showToast(appContext: Context, message: String) {
        withContext(Dispatchers.Main) {
            Toast.makeText(appContext, message, Toast.LENGTH_SHORT).show()
        }
    }

    companion object {
        private const val TAG = "WidgetUndoReceiver"
        private const val REMOTE_TIMEOUT_MS = 6_500L

        const val ACTION_UNDO_RECORD = "com.jihocare.app.widget.ACTION_UNDO_RECORD"
        const val EXTRA_UNDO_TOKEN = "extra_undo_token"
        const val EXTRA_NOTIFICATION_ID = "extra_notification_id"
    }
}
