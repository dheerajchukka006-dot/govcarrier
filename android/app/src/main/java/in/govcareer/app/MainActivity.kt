package in.govcareer.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.core.content.ContextCompat
import in.govcareer.app.data.local.OfflineCacheStore
import in.govcareer.app.data.repository.AuthRepository
import in.govcareer.app.data.repository.OpportunityRepository
import in.govcareer.app.data.repository.UserSyncRepository
import in.govcareer.app.ui.navigation.GovCareerNavHost
import in.govcareer.app.ui.theme.GovCareerTheme
import in.govcareer.app.update.UpdateManager

class MainActivity : ComponentActivity() {
    private val deepLinkState = mutableStateOf<String?>(null)

    private val notificationPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ ->
            // Permission result handled gracefully; app continues working either way.
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        deepLinkState.value = intent?.data?.toString()
        requestNotificationPermissionIfNeeded()

        setContent {
            GovCareerTheme {
                val cache = remember { OfflineCacheStore(applicationContext) }
                val oppRepo = remember { OpportunityRepository(cache) }
                val authRepo = remember { AuthRepository() }
                val userSyncRepo = remember { UserSyncRepository() }
                val updateManager = remember { UpdateManager(applicationContext) }

                GovCareerNavHost(
                    cache = cache,
                    oppRepo = oppRepo,
                    authRepo = authRepo,
                    userSyncRepo = userSyncRepo,
                    updateManager = updateManager,
                    initialDeepLink = deepLinkState.value
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        deepLinkState.value = intent.data?.toString()
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }
}
