package in.govcareer.app.notifications

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import in.govcareer.app.MainActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class GovCareerMessagingService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        CoroutineScope(Dispatchers.IO).launch {
            FcmTokenManager.syncCurrentTokenWithBackend(applicationContext, explicitToken = token)
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val title = message.notification?.title ?: message.data["title"] ?: "GovCareer Update"
        val body = message.notification?.body ?: message.data["body"] ?: return
        val category = message.data["category"] ?: "recruitment"
        val deepLink = message.data["deepLink"] ?: "govcareer://explore"
        val dedupeKey = message.data["dedupeKey"] ?: message.messageId ?: "$category:$title:$body"

        if (FcmTokenManager.isDuplicateAndMarkSeen(applicationContext, dedupeKey)) {
            return
        }

        FcmTokenManager.ensureNotificationChannels(applicationContext)
        val channelId = if (category in setOf(
                "recruitment", "army_agniveer", "banking_railways", "deadline",
                "admit_card", "exam", "answer_key", "result", "announcement", "app_update"
            )
        ) category else "recruitment"

        val safeUri = if (deepLink.startsWith("govcareer://")) Uri.parse(deepLink) else Uri.parse("govcareer://explore")
        val intent = Intent(Intent.ACTION_VIEW, safeUri, this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val requestCode = dedupeKey.hashCode()
        val pending = PendingIntent.getActivity(
            this,
            requestCode,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val notification = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pending)
            .build()
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(requestCode, notification)
    }
}
