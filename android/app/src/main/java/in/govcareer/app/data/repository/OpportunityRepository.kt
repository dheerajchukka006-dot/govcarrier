package in.govcareer.app.data.repository

import in.govcareer.app.data.local.OfflineCacheStore
import in.govcareer.app.data.model.ExamEvent
import in.govcareer.app.data.model.Recruitment
import in.govcareer.app.data.model.SyncManifest
import in.govcareer.app.data.model.WebsiteAnnouncement
import in.govcareer.app.data.remote.ApiClient
import java.time.Instant

data class OpportunityFeedResult(
    val items: List<Recruitment>,
    val isOfflineCache: Boolean,
    val lastSyncedAt: String?,
    val errorMessage: String? = null
)

class OpportunityRepository(private val cache: OfflineCacheStore) {
    suspend fun fetchOpportunities(): OpportunityFeedResult {
        return try {
            val response = ApiClient.api.getOpportunities(includeArchived = true)
            val syncedAt = response.lastSuccessAt ?: Instant.now().toString()
            cache.saveOpportunities(response.items, syncedAt)
            OpportunityFeedResult(
                items = response.items,
                isOfflineCache = false,
                lastSyncedAt = syncedAt
            )
        } catch (ex: Exception) {
            val (cached, syncedAt) = cache.loadOpportunities()
            OpportunityFeedResult(
                items = cached,
                isOfflineCache = true,
                lastSyncedAt = syncedAt,
                errorMessage = ex.message
            )
        }
    }

    suspend fun fetchExams(): List<ExamEvent> {
        return try {
            val res = ApiClient.api.getExams()
            cache.saveExams(res.items)
            res.items
        } catch (_: Exception) {
            cache.loadExams()
        }
    }

    suspend fun fetchAnnouncements(): List<WebsiteAnnouncement> {
        return try {
            val res = ApiClient.api.getAnnouncements()
            val active = res.items.filter { it.active && it.showInApp }
            cache.saveAnnouncements(active)
            active
        } catch (_: Exception) {
            cache.loadAnnouncements()
        }
    }

    suspend fun fetchManifest(): SyncManifest? {
        return runCatching { ApiClient.api.getSyncManifest() }.getOrNull()
    }
}
