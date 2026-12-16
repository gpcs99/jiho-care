package com.jihocare.app

import android.app.Application
import com.jihocare.app.data.FirestoreRepository
import com.jihocare.app.sync.CareNotificationHelper
import com.jihocare.app.sync.WidgetRefreshWorker

class JihoCareApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        FirestoreRepository.ensureInitialized(this)
        CareNotificationHelper.ensureChannels(this)
        WidgetRefreshWorker.schedulePeriodic(this)
    }
}
