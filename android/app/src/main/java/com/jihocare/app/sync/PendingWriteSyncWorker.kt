package com.jihocare.app.sync

import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.widget.JihoWidgetProvider
import java.util.concurrent.TimeUnit

class PendingWriteSyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val result = PendingWriteFlusher.flushAll(applicationContext)
        if (result.sentCount > 0 || result.remainingCount == 0) {
            val effective = CarePrefs(applicationContext).loadEffectiveState()
            JihoWidgetProvider.updateAllWidgets(applicationContext, effective)
            CareNotificationHelper.updateSyncNotification(applicationContext, effective)
        }
        return if (result.remainingCount > 0) {
            Log.i(TAG, "Pending writes remaining=${result.remainingCount}; scheduling retry")
            Result.retry()
        } else {
            Result.success()
        }
    }

    companion object {
        private const val TAG = "PendingWriteSyncWorker"
        private const val WORK_NAME = "jiho_pending_write_sync"

        fun enqueue(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val req = OneTimeWorkRequestBuilder<PendingWriteSyncWorker>()
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
                WORK_NAME,
                ExistingWorkPolicy.APPEND_OR_REPLACE,
                req
            )
        }
    }
}
