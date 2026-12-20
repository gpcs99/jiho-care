package com.jihocare.app.sync

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.widget.JihoWidgetProvider
import java.util.concurrent.TimeUnit

class WidgetRefreshWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        return try {
            val prefs = CarePrefs(applicationContext)
            PendingWriteFlusher.flushAll(applicationContext)
            val state = FirestoreRepository.fetchBoardState(applicationContext)
            prefs.saveCachedState(state)
            val effectiveState = prefs.loadEffectiveState()
            JihoWidgetProvider.updateAllWidgets(applicationContext, effectiveState)
            CareNotificationHelper.updateSyncNotification(applicationContext, effectiveState)
            CareNotificationHelper.maybeNotifyFamilyEvent(applicationContext, state)
            CareNotificationHelper.maybeNotifySmartReminders(applicationContext, effectiveState)
            if (prefs.hasPendingWrites()) {
                PendingWriteSyncWorker.enqueue(applicationContext)
            }
            Result.success()
        } catch (e: Exception) {
            Log.e(TAG, "Periodic widget refresh failed", e)
            Result.retry()
        }
    }

    companion object {
        private const val TAG = "WidgetRefreshWorker"
        private const val PERIODIC_WORK_NAME = "jiho_widget_periodic_refresh"
        private const val ONETIME_WORK_NAME = "jiho_widget_immediate_refresh"

        fun schedulePeriodic(context: Context) {
            val req = PeriodicWorkRequestBuilder<WidgetRefreshWorker>(15, TimeUnit.MINUTES).build()
            WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
                PERIODIC_WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                req
            )
        }

        fun triggerOneTimeRefresh(context: Context) {
            val req = OneTimeWorkRequestBuilder<WidgetRefreshWorker>().build()
            WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
                ONETIME_WORK_NAME,
                ExistingWorkPolicy.REPLACE,
                req
            )
        }
    }
}
