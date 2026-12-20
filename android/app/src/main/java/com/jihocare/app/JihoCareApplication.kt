package com.jihocare.app

import android.app.Application
import com.jihocare.app.data.CarePrefs
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.sync.CareNotificationHelper
import com.jihocare.app.sync.PendingWriteSyncWorker
import com.jihocare.app.sync.WidgetRefreshWorker
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

class JihoCareApplication : Application() {

    val appScope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        FirestoreRepository.ensureInitialized(this)
        CareNotificationHelper.ensureChannels(this)
        WidgetRefreshWorker.schedulePeriodic(this)
        if (CarePrefs(this).hasPendingWrites()) {
            PendingWriteSyncWorker.enqueue(this)
        }
    }
}
