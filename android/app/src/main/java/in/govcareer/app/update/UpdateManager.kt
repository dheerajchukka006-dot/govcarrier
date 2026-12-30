package in.govcareer.app.update

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import in.govcareer.app.data.model.LatestReleaseMeta
import in.govcareer.app.data.remote.ApiClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest

class UpdateManager(private val context: Context) {

    fun isUpdateRequired(release: LatestReleaseMeta, currentVersionCode: Int): Boolean {
        return release.isMandatory && currentVersionCode < release.minSupportedVersionCode
    }

    fun isUpdateAvailable(release: LatestReleaseMeta, currentVersionCode: Int): Boolean {
        return release.versionCode > currentVersionCode
    }

    suspend fun downloadAndVerifyApk(
        release: LatestReleaseMeta,
        onProgress: (Float) -> Unit
    ): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            val dir = File(context.cacheDir, "updates").apply { mkdirs() }
            val safeName = "GovCareer-v${release.versionName.replace(Regex("[^0-9A-Za-z._-]"), "")}.apk"
            val target = File(dir, safeName)
            val fullUrl = ApiClient.resolveAbsoluteUrl(release.downloadUrl)
            val body = ApiClient.api.downloadFile(fullUrl)
            val total = if (release.fileSizeBytes > 0) release.fileSizeBytes else body.contentLength()
            val digest = MessageDigest.getInstance("SHA-256")
            var written = 0L

            body.byteStream().use { input ->
                target.outputStream().use { output ->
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
            if (release.sha256.isNotBlank() && !actualSha.equals(release.sha256, ignoreCase = true)) {
                target.delete()
                error("Downloaded APK SHA-256 checksum mismatch. Aborted for safety.")
            }
            target
        }
    }

    fun launchInstaller(apkFile: File) {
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
    }
}
