package in.govcareer.app

import android.app.Application
import in.govcareer.app.notifications.FcmTokenManager
import in.govcareer.app.sync.OpportunitySyncWorker

class GovCareerApp : Application() {
    override fun onCreate() {
        super.onCreate()
        FcmTokenManager.isFirebaseReady(this)
        FcmTokenManager.ensureNotificationChannels(this)
        OpportunitySyncWorker.schedule(this)
    }
}
