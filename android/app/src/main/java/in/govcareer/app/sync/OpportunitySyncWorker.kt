package in.govcareer.app.sync

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import in.govcareer.app.data.local.OfflineCacheStore
import in.govcareer.app.data.repository.OpportunityRepository
import in.govcareer.app.update.UpdateManager
import java.util.concurrent.TimeUnit

class OpportunitySyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val repo = OpportunityRepository(OfflineCacheStore(applicationContext))
        val feed = repo.fetchOpportunities()
        repo.fetchExams()
        repo.fetchAnnouncements()
        runCatching { UpdateManager(applicationContext).checkForUpdateAndNotify() }
        return if (!feed.isOfflineCache) Result.success() else Result.retry()
    }

    companion object {
        private const val WORK_NAME = "govcareer_periodic_sync"

        fun schedule(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val request = PeriodicWorkRequestBuilder<OpportunitySyncWorker>(6, TimeUnit.HOURS)
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request
            )
        }
    }
}
