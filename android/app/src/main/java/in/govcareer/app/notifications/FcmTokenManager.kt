package in.govcareer.app.notifications

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.messaging.FirebaseMessaging
import in.govcareer.app.BuildConfig
import in.govcareer.app.data.model.DeviceRegistrationRequest
import in.govcareer.app.data.remote.ApiClient
import kotlinx.coroutines.tasks.await
import java.util.UUID

object FcmTokenManager {
    private const val PREFS = "govcareer_device"
    private const val KEY_DEVICE_ID = "device_id"
    private const val KEY_SEEN_IDS = "seen_notification_ids"

    val DEFAULT_TOPICS = listOf(
        "all_jobs",
        "army_agniveer",
        "banking_railways",
        "deadlines",
        "admit_cards",
        "exams",
        "answer_keys",
        "results",
        "announcements",
        "app_updates"
    )

    private val CHANNEL_DEFINITIONS = listOf(
        "recruitment" to ("New Verified Jobs" to NotificationManager.IMPORTANCE_DEFAULT),
        "army_agniveer" to ("Army & Agniveer Alerts" to NotificationManager.IMPORTANCE_DEFAULT),
        "banking_railways" to ("Banking & Railways Alerts" to NotificationManager.IMPORTANCE_DEFAULT),
        "deadline" to ("Closing-Date Reminders" to NotificationManager.IMPORTANCE_HIGH),
        "admit_card" to ("Admit Cards" to NotificationManager.IMPORTANCE_HIGH),
        "exam" to ("Examination Announcements" to NotificationManager.IMPORTANCE_DEFAULT),
        "answer_key" to ("Answer Keys" to NotificationManager.IMPORTANCE_DEFAULT),
        "result" to ("Results & Merit Lists" to NotificationManager.IMPORTANCE_HIGH),
        "announcement" to ("Important Announcements" to NotificationManager.IMPORTANCE_DEFAULT),
        "app_update" to ("App Updates" to NotificationManager.IMPORTANCE_HIGH)
    )

    fun isFirebaseReady(context: Context): Boolean {
        return runCatching {
            if (FirebaseApp.getApps(context).isEmpty()) {
                FirebaseApp.initializeApp(context) != null
            } else {
                true
            }
        }.getOrDefault(false)
    }

    fun getOrCreateDeviceId(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return prefs.getString(KEY_DEVICE_ID, null) ?: UUID.randomUUID().toString().also {
            prefs.edit().putString(KEY_DEVICE_ID, it).apply()
        }
    }

    fun ensureNotificationChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        CHANNEL_DEFINITIONS.forEach { (id, meta) ->
            val (label, importance) = meta
            if (manager.getNotificationChannel(id) == null) {
                manager.createNotificationChannel(NotificationChannel(id, label, importance))
            }
        }
    }

    fun isDuplicateAndMarkSeen(context: Context, dedupeKey: String): Boolean {
        if (dedupeKey.isBlank()) return false
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val existing = prefs.getStringSet(KEY_SEEN_IDS, emptySet())?.toMutableSet() ?: mutableSetOf()
        if (existing.contains(dedupeKey)) return true
        existing.add(dedupeKey)
        // Cap persisted history so preferences remain small
        val trimmed = if (existing.size > 100) existing.toList().takeLast(100).toSet() else existing
        prefs.edit().putStringSet(KEY_SEEN_IDS, trimmed).apply()
        return false
    }

    suspend fun syncCurrentTokenWithBackend(context: Context, explicitToken: String? = null) {
        if (!isFirebaseReady(context)) return
        val user = runCatching { FirebaseAuth.getInstance().currentUser }.getOrNull() ?: return
        // Ensure topics are subscribed even before backend registration completes
        DEFAULT_TOPICS.forEach { topic ->
            runCatching { FirebaseMessaging.getInstance().subscribeToTopic(topic) }
        }
        val token = explicitToken ?: runCatching {
            FirebaseMessaging.getInstance().token.await()
        }.getOrNull()
        if (token.isNullOrBlank()) return
        val deviceId = getOrCreateDeviceId(context)
        runCatching {
            // Refresh Firebase ID token safely before hitting authenticated backend endpoint
            user.getIdToken(false).await()
            ApiClient.api.registerDevice(
                DeviceRegistrationRequest(
                    deviceId = deviceId,
                    platform = "android",
                    fcmToken = token,
                    appVersion = BuildConfig.VERSION_NAME,
                    topics = DEFAULT_TOPICS,
                    enabled = true
                )
            )
        }
    }

    suspend fun unregisterOnLogout(context: Context) {
        val deviceId = getOrCreateDeviceId(context)
        runCatching {
            ApiClient.api.unregisterDevice(mapOf("deviceId" to deviceId))
        }
        if (isFirebaseReady(context)) {
            runCatching { FirebaseMessaging.getInstance().deleteToken().await() }
        }
    }
}
