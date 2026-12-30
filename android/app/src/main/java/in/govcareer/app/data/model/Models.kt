package in.govcareer.app.data.model

import kotlinx.serialization.Serializable

@Serializable
data class Recruitment(
    val id: String,
    val orgName: String = "",
    val title: String = "",
    val postName: String = "",
    val advtNo: String = "",
    val category: String = "",
    val subCategory: String = "",
    val sector: String = "",
    val jurisdiction: String = "central",
    val state: String = "All India",
    val vacancies: Int = 0,
    val minQualification: String = "",
    val qualificationDetail: String = "",
    val minMarksPercent: Double = 0.0,
    val minAge: Int? = null,
    val maxAge: Int? = null,
    val ageCutoffDate: String = "",
    val experienceYears: Double = 0.0,
    val salaryLabel: String = "",
    val payLevel: String = "",
    val applicationFee: String = "",
    val deadline: String = "",
    val effectiveDeadline: String = "",
    val examDate: String = "",
    val selectionProcess: String = "",
    val officialPageUrl: String = "",
    val officialPdfUrl: String = "",
    val officialApplyUrl: String = "",
    val summary: String = "",
    val verificationStatus: String = "published",
    val isArchived: Boolean = false
)

@Serializable
data class OpportunitiesResponse(
    val items: List<Recruitment> = emptyList(),
    val total: Int = 0,
    val activeCount: Int = 0,
    val archivedCount: Int = 0,
    val closingSoonCount: Int = 0,
    val istToday: String = "",
    val lastSuccessAt: String? = null,
    val upstreamConnected: Boolean = false
)

@Serializable
data class OfficialSource(
    val id: String = "",
    val orgName: String = "",
    val category: String = "",
    val recruitmentUrl: String = "",
    val healthStatus: String = "healthy"
)

@Serializable
data class SourcesResponse(
    val items: List<OfficialSource> = emptyList(),
    val total: Int = 0
)

@Serializable
data class ExamEvent(
    val id: String = "",
    val orgName: String = "",
    val title: String = "",
    val type: String = "exam",
    val eventDate: String = "",
    val officialUrl: String = "",
    val instructions: String = ""
)

@Serializable
data class ExamsResponse(
    val items: List<ExamEvent> = emptyList(),
    val total: Int = 0
)

@Serializable
data class WebsiteAnnouncement(
    val id: String = "",
    val title: String = "",
    val message: String = "",
    val type: String = "info",
    val ctaLabel: String = "",
    val ctaUrl: String = "",
    val priority: String = "normal",
    val active: Boolean = true,
    val showInApp: Boolean = true,
    val expiresAt: String = ""
)

@Serializable
data class AnnouncementsResponse(
    val items: List<WebsiteAnnouncement> = emptyList(),
    val total: Int = 0
)

@Serializable
data class LatestReleaseMeta(
    val id: String = "",
    val packageName: String = "in.govcareer.app",
    val versionName: String = "",
    val versionCode: Int = 1,
    val minSupportedVersionCode: Int = 1,
    val minSdkVersion: Int = 26,
    val isMandatory: Boolean = false,
    val downloadUrl: String = "/api/app/download/latest",
    val sha256: String = "",
    val fileSizeBytes: Long = 0L,
    val supportedAndroid: String = "Android 8.0+ (API 26+)",
    val signingVerified: Boolean = false,
    val signingCertSha256: String = "",
    val binaryPresent: Boolean = true,
    val releaseNotes: String = "",
    val publishedAt: String? = null
)

@Serializable
data class AppVersionResponse(
    val available: Boolean = false,
    val websiteVersion: String = "",
    val release: LatestReleaseMeta? = null,
    val message: String? = null
)

@Serializable
data class SyncManifest(
    val websiteVersion: String = "",
    val contentVersion: String = "",
    val lastSyncAt: String? = null,
    val istToday: String = "",
    val activeJobsCount: Int = 0,
    val archivedJobsCount: Int = 0,
    val closingSoonCount: Int = 0,
    val examsCount: Int = 0,
    val sourcesCount: Int = 0,
    val announcementsCount: Int = 0,
    val latestAndroidRelease: LatestReleaseMeta? = null
)

@Serializable
data class DeviceRegistrationRequest(
    val deviceId: String,
    val platform: String = "android",
    val fcmToken: String = "",
    val appVersion: String = "",
    val topics: List<String> = emptyList(),
    val enabled: Boolean = true
)

@Serializable
data class UserProfile(
    val uid: String = "",
    val displayName: String = "",
    val email: String = "",
    val dob: String = "",
    val category: String = "UR",
    val highestQualification: String = "",
    val stream: String = "",
    val marksPercent: Double? = null,
    val experienceYears: Double = 0.0,
    val domicileState: String = "All India",
    val role: String = "candidate"
)

@Serializable
data class SavedJob(
    val recId: String = "",
    val title: String = "",
    val orgName: String = "",
    val category: String = "",
    val deadline: String = "",
    val savedAt: Long = 0L
)

@Serializable
data class ApplicationItem(
    val id: String = "",
    val recId: String = "",
    val title: String = "",
    val orgName: String = "",
    val status: String = "interested",
    val deadline: String = "",
    val notes: String = ""
)

@Serializable
data class AppNotificationItem(
    val id: String = "",
    val title: String = "",
    val body: String = "",
    val category: String = "recruitment",
    val deepLink: String = "govcareer://explore",
    val read: Boolean = false,
    val createdAt: String = ""
)

enum class EligibilityStatus {
    ELIGIBLE,
    POTENTIALLY_ELIGIBLE,
    NOT_ELIGIBLE,
    INSUFFICIENT_INFO
}

data class EligibilityCheckItem(
    val criterion: String,
    val passed: Boolean?,
    val detail: String
)

data class EligibilityResult(
    val status: EligibilityStatus,
    val summary: String,
    val checks: List<EligibilityCheckItem>,
    val missingFields: List<String>,
    val disclaimer: String
)
