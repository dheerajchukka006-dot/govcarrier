package in.govcareer.app.update

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.content.FileProvider
import in.govcareer.app.BuildConfig
import in.govcareer.app.MainActivity
import in.govcareer.app.data.model.LatestReleaseMeta
import in.govcareer.app.data.remote.ApiClient
import in.govcareer.app.notifications.FcmTokenManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest

data class UpdateEvaluation(
    val hasUpdate: Boolean,
    val compatible: Boolean,
    val mandatory: Boolean,
    val release: LatestReleaseMeta,
    val incompatibilityReason: String? = null
)

class UpdateManager(private val context: Context) {

    fun isUpdateRequired(release: LatestReleaseMeta, currentVersionCode: Int): Boolean {
        return release.isMandatory && currentVersionCode < release.minSupportedVersionCode
    }

    fun isUpdateAvailable(release: LatestReleaseMeta, currentVersionCode: Int): Boolean {
        return release.versionCode > currentVersionCode
    }

    /**
     * Evaluate whether a published release is newer, mandatory, and compatible with this device
     * before showing an install CTA or allowing a mandatory lock.
     */
    fun evaluateUpdate(release: LatestReleaseMeta, currentVersionCode: Int): UpdateEvaluation {
        val hasNewer = release.versionCode > currentVersionCode
        if (!hasNewer) {
            return UpdateEvaluation(
                hasUpdate = false,
                compatible = true,
                mandatory = false,
                release = release
            )
        }
        val expectedPackage = context.packageName
        if (release.packageName.isNotBlank() && release.packageName != expectedPackage) {
            return UpdateEvaluation(
                hasUpdate = true,
                compatible = false,
                mandatory = false, // Never trap users on an incompatible package ID
                release = release,
                incompatibilityReason = "Package ID mismatch: server release is '${release.packageName}' but installed app is '$expectedPackage'."
            )
        }
        if (release.minSdkVersion > Build.VERSION.SDK_INT) {
            return UpdateEvaluation(
                hasUpdate = true,
                compatible = false,
                mandatory = false, // Never trap users on an unsupported Android OS
                release = release,
                incompatibilityReason = "Requires Android API ${release.minSdkVersion}+ (this device runs API ${Build.VERSION.SDK_INT})."
            )
        }
        if (!release.binaryPresent) {
            return UpdateEvaluation(
                hasUpdate = true,
                compatible = false,
                mandatory = false,
                release = release,
                incompatibilityReason = "Release v${release.versionName} metadata is published, but its APK binary is temporarily unavailable on the server."
            )
        }
        val installedCertSha = getInstalledSigningCertSha256()
        val serverCertSha = release.signingCertSha256.replace(":", "").trim().lowercase()
        val serverLooksLikeCertHash = serverCertSha.length == 64 && serverCertSha.all { it in '0'..'9' || it in 'a'..'f' }
        val serverCertIsNotApkFileHash = serverCertSha != release.sha256.lowercase()
        if (
            installedCertSha != null &&
            release.signingVerified &&
            serverLooksLikeCertHash &&
            serverCertIsNotApkFileHash &&
            !installedCertSha.equals(serverCertSha, ignoreCase = true)
        ) {
            return UpdateEvaluation(
                hasUpdate = true,
                compatible = false,
                mandatory = false,
                release = release,
                incompatibilityReason = "Signing certificate mismatch detected between this installed build and release v${release.versionName}. Android cannot install this update in place without matching signing keys."
            )
        }

        val mandatory = isUpdateRequired(release, currentVersionCode)
        return UpdateEvaluation(
            hasUpdate = true,
            compatible = true,
            mandatory = mandatory,
            release = release
        )
    }

    suspend fun fetchLatestReleaseEvaluation(currentVersionCode: Int = BuildConfig.VERSION_CODE): UpdateEvaluation? =
        withContext(Dispatchers.IO) {
            val response = runCatching { ApiClient.api.getAppVersion(refresh = 1) }.getOrNull()
            val release = response?.release ?: runCatching {
                ApiClient.api.getSyncManifest().latestAndroidRelease
            }.getOrNull() ?: return@withContext null

            val merged = if (response != null) {
                release.copy(binaryPresent = response.available && release.binaryPresent)
            } else {
                release
            }
            evaluateUpdate(merged, currentVersionCode)
        }

    /**
     * Used by periodic WorkManager background checks to surface a standard Android update notification
     * without silently downloading or installing anything.
     */
    suspend fun checkForUpdateAndNotify(): Boolean {
        val eval = fetchLatestReleaseEvaluation(BuildConfig.VERSION_CODE) ?: return false
        if (!eval.hasUpdate || !eval.compatible) return false
        val dedupeKey = "update_v${eval.release.versionCode}"
        if (FcmTokenManager.isDuplicateAndMarkSeen(context, dedupeKey)) {
            return true
        }
        FcmTokenManager.ensureNotificationChannels(context)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val intent = Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse("govcareer://update")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            eval.release.versionCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val title = if (eval.mandatory) {
            "Required GovCareer Update v${eval.release.versionName}"
        } else {
            "GovCareer Update Available v${eval.release.versionName}"
        }
        val body = eval.release.releaseNotes.ifBlank {
            "Tap to review release details and update securely."
        }
        val notification = NotificationCompat.Builder(context, "app_update")
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()
        runCatching { manager.notify(9000 + eval.release.versionCode, notification) }
        return true
    }

    suspend fun downloadAndVerifyApk(
        release: LatestReleaseMeta,
        onProgress: (Float) -> Unit
    ): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            val preCheck = evaluateUpdate(release, BuildConfig.VERSION_CODE)
            if (!preCheck.compatible) {
                error(preCheck.incompatibilityReason ?: "This APK release is incompatible with your device.")
            }

            val dir = File(context.cacheDir, "updates").apply { mkdirs() }
            val safeName = "GovCareer-v${release.versionName.replace(Regex("[^0-9A-Za-z._-]"), "")}-${release.versionCode}.apk"
            val target = File(dir, safeName)
            val tmp = File(dir, "$safeName.part")

            // Prefer release-pinned download endpoint when ID is present
            val preferredPath = if (release.id.isNotBlank()) {
                "/api/app/download/release/${release.id}"
            } else {
                release.downloadUrl
            }
            val fullUrl = ApiClient.resolveAbsoluteUrl(preferredPath)
            val body = ApiClient.api.downloadFile(fullUrl)
            val total = if (release.fileSizeBytes > 0) release.fileSizeBytes else body.contentLength()
            val digest = MessageDigest.getInstance("SHA-256")
            var written = 0L

            body.byteStream().use { input ->
                tmp.outputStream().use { output ->
                    val buffer = ByteArray(16 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        output.write(buffer, 0, read)
                        digest.update(buffer, 0, read)
                        written += read
                        if (total > 0) {
                            onProgress((written.toFloat() / total.toFloat()).coerceIn(0f, 1f))
                        }
                    }
                }
            }

            val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
            if (release.sha256.isBlank() || !actualSha.equals(release.sha256, ignoreCase = true)) {
                tmp.delete()
                error("Downloaded APK SHA-256 checksum mismatch. Aborted for safety.")
            }

            if (target.exists()) target.delete()
            if (!tmp.renameTo(target)) {
                tmp.copyTo(target, overwrite = true)
                tmp.delete()
            }

            // Full Android Package Archive compatibility verification before launching installer
            val compatError = verifyDownloadedArchiveCompatibility(target, BuildConfig.VERSION_CODE)
            if (compatError != null) {
                target.delete()
                error(compatError)
            }

            target
        }
    }

    private fun verifyDownloadedArchiveCompatibility(apkFile: File, currentVersionCode: Int): String? {
        val pm = context.packageManager
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            PackageManager.GET_SIGNING_CERTIFICATES
        } else {
            @Suppress("DEPRECATION")
            PackageManager.GET_SIGNATURES
        }
        val archiveInfo: PackageInfo = pm.getPackageArchiveInfo(apkFile.absolutePath, flags)
            ?: return "Downloaded APK could not be parsed by Android PackageManager. File may be corrupted."

        if (archiveInfo.packageName != context.packageName) {
            return "APK package ID mismatch: downloaded '${archiveInfo.packageName}', expected '${context.packageName}'."
        }

        val archiveVersionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            archiveInfo.longVersionCode
        } else {
            @Suppress("DEPRECATION")
            archiveInfo.versionCode.toLong()
        }
        if (archiveVersionCode <= currentVersionCode.toLong()) {
            return "Downloaded APK versionCode ($archiveVersionCode) is not newer than installed versionCode ($currentVersionCode)."
        }

        val archiveAppInfo = archiveInfo.applicationInfo
        if (archiveAppInfo != null && archiveAppInfo.minSdkVersion > Build.VERSION.SDK_INT) {
            return "Downloaded APK requires Android API ${archiveAppInfo.minSdkVersion}+ (device runs API ${Build.VERSION.SDK_INT})."
        }

        val installedCerts = getInstalledSigningCertSha256Set()
        val archiveCerts = extractSigningCertSha256Set(archiveInfo)
        if (installedCerts.isNotEmpty() && archiveCerts.isNotEmpty()) {
            val shared = installedCerts.intersect(archiveCerts)
            if (shared.isEmpty()) {
                return "Signing certificate mismatch: Android will reject this update because the APK is signed with a different key than the installed app."
            }
        }
        return null
    }

    private fun getInstalledSigningCertSha256(): String? {
        return getInstalledSigningCertSha256Set().firstOrNull()
    }

    private fun getInstalledSigningCertSha256Set(): Set<String> {
        return runCatching {
            val pm = context.packageManager
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageManager.GET_SIGNING_CERTIFICATES
            } else {
                @Suppress("DEPRECATION")
                PackageManager.GET_SIGNATURES
            }
            val pkgInfo = pm.getPackageInfo(context.packageName, flags)
            extractSigningCertSha256Set(pkgInfo)
        }.getOrDefault(emptySet())
    }

    private fun extractSigningCertSha256Set(info: PackageInfo): Set<String> {
        val sigs: Array<Signature> = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val signingInfo = info.signingInfo ?: return emptySet()
            if (signingInfo.hasMultipleSigners()) {
                signingInfo.apkContentsSigners ?: emptyArray()
            } else {
                signingInfo.signingCertificateHistory ?: emptyArray()
            }
        } else {
            @Suppress("DEPRECATION")
            info.signatures ?: emptyArray()
        }
        return sigs.mapNotNull { sig ->
            runCatching {
                val digest = MessageDigest.getInstance("SHA-256").digest(sig.toByteArray())
                digest.joinToString("") { "%02x".format(it) }
            }.getOrNull()
        }.toSet()
    }

    fun canRequestPackageInstalls(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    fun openInstallUnknownAppsSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        }
    }

    fun launchInstaller(apkFile: File): Boolean {
        if (!canRequestPackageInstalls()) {
            openInstallUnknownAppsSettings()
            return false
        }
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        return true
    }
}
