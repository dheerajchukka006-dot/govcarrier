package in.govcareer.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import in.govcareer.app.data.model.LatestReleaseMeta
import in.govcareer.app.data.repository.AuthRepository
import in.govcareer.app.ui.theme.BorderSoft
import in.govcareer.app.ui.theme.BrandLavender
import in.govcareer.app.ui.theme.BrandLavenderSoft
import in.govcareer.app.ui.theme.BrandViolet
import in.govcareer.app.ui.theme.BrandVioletBright
import in.govcareer.app.ui.theme.StatusError
import in.govcareer.app.ui.theme.TextMuted
import in.govcareer.app.ui.theme.TextPrimary
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun SplashScreen(onFinished: () -> Unit) {
    var started by remember { mutableStateOf(false) }
    val alpha by animateFloatAsState(
        targetValue = if (started) 1f else 0f,
        animationSpec = tween(durationMillis = 700),
        label = "splashFade"
    )
    LaunchedEffect(Unit) {
        started = true
        delay(1200)
        onFinished()
    }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(listOf(BrandViolet, BrandVioletBright, Color(0xFF9F84FF)))
            ),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier.alpha(alpha).padding(32.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Box(
                modifier = Modifier
                    .size(76.dp)
                    .clip(RoundedCornerShape(22.dp))
                    .background(Color.White.copy(alpha = 0.2f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Rounded.Shield,
                    contentDescription = "GovCareer",
                    tint = Color.White,
                    modifier = Modifier.size(40.dp)
                )
            }
            Spacer(modifier = Modifier.height(20.dp))
            Text(
                text = "GovCareer",
                style = MaterialTheme.typography.displaySmall,
                color = Color.White
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "Every Opportunity. Every Career. One Platform.",
                style = MaterialTheme.typography.bodyMedium,
                color = Color.White.copy(alpha = 0.9f),
                textAlign = TextAlign.Center
            )
        }
    }
}

@Composable
fun OnboardingScreen(onComplete: () -> Unit) {
    val slides = listOf(
        Triple(Icons.Rounded.Shield, "Verified Official Feeds", "Live Central, State, Defence, Railway, Banking, PSU & Technical notifications synced directly from verified sources."),
        Triple(Icons.Rounded.CheckCircle, "Deterministic Eligibility", "Check qualification, age cutoff, marks, and reservation relaxations with transparent 4-state rules — zero guesswork."),
        Triple(Icons.Rounded.Bookmark, "Cross-Device Sync", "Your saved jobs, profile, and application tracker stay synchronized between this Android app and the GovCareer website.")
    )
    var index by remember { mutableStateOf(0) }
    val (icon, title, body) = slides[index]

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(BrandLavenderSoft, Color.White)))
            .padding(28.dp),
        verticalArrangement = Arrangement.SpaceBetween,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            TextButton(onClick = onComplete) { Text("Skip", color = BrandViolet) }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                modifier = Modifier
                    .size(88.dp)
                    .clip(RoundedCornerShape(26.dp))
                    .background(BrandViolet.copy(alpha = 0.12f)),
                contentAlignment = Alignment.Center
            ) {
                Icon(icon, contentDescription = null, tint = BrandViolet, modifier = Modifier.size(44.dp))
            }
            Spacer(modifier = Modifier.height(28.dp))
            Text(title, style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center)
            Spacer(modifier = Modifier.height(12.dp))
            Text(body, style = MaterialTheme.typography.bodyMedium, color = TextMuted, textAlign = TextAlign.Center)
            Spacer(modifier = Modifier.height(24.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                slides.indices.forEach { i ->
                    Box(
                        modifier = Modifier
                            .height(6.dp)
                            .clip(RoundedCornerShape(3.dp))
                            .background(if (i == index) BrandViolet else BrandLavender.copy(alpha = 0.4f))
                            .size(width = if (i == index) 26.dp else 8.dp, height = 6.dp)
                    )
                }
            }
        }
        Button(
            onClick = { if (index < slides.lastIndex) index++ else onComplete() },
            modifier = Modifier.fillMaxWidth().height(52.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(containerColor = BrandViolet)
        ) {
            Text(if (index < slides.lastIndex) "Next" else "Get Started", fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
fun AuthScreen(
    authRepo: AuthRepository,
    onAuthenticated: () -> Unit,
    onContinueGuest: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var isRegister by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var infoMsg by remember { mutableStateOf<String?>(null) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(24.dp),
        verticalArrangement = Arrangement.Center
    ) {
        Text("GovCareer Account", style = MaterialTheme.typography.headlineMedium)
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            "Sign in with the same Firebase account you use on the website to sync saved jobs and tracker status.",
            style = MaterialTheme.typography.bodySmall
        )
        Spacer(modifier = Modifier.height(20.dp))

        if (isRegister) {
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Full Name") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(modifier = Modifier.height(10.dp))
        }
        OutlinedTextField(
            value = email,
            onValueChange = { email = it },
            label = { Text("Email Address") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )
        Spacer(modifier = Modifier.height(10.dp))
        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text("Password") },
            singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            modifier = Modifier.fillMaxWidth()
        )

        errorMsg?.let {
            Spacer(modifier = Modifier.height(10.dp))
            Text(it, color = StatusError, style = MaterialTheme.typography.bodySmall)
        }
        infoMsg?.let {
            Spacer(modifier = Modifier.height(10.dp))
            Text(it, color = BrandViolet, style = MaterialTheme.typography.bodySmall)
        }

        Spacer(modifier = Modifier.height(16.dp))
        Button(
            onClick = {
                loading = true; errorMsg = null; infoMsg = null
                scope.launch {
                    val result = if (isRegister) {
                        authRepo.registerWithEmail(name, email, password)
                    } else {
                        authRepo.signInWithEmail(email, password)
                    }
                    loading = false
                    result.onSuccess { onAuthenticated() }
                        .onFailure { errorMsg = it.message ?: "Authentication failed." }
                }
            },
            enabled = !loading && email.isNotBlank() && password.length >= 6,
            modifier = Modifier.fillMaxWidth().height(50.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(containerColor = BrandViolet)
        ) {
            if (loading) CircularProgressIndicator(color = Color.White, modifier = Modifier.size(18.dp))
            else Text(if (isRegister) "Create Account" else "Sign In")
        }

        Spacer(modifier = Modifier.height(10.dp))
        OutlinedButton(
            onClick = {
                loading = true; errorMsg = null
                scope.launch {
                    val res = authRepo.signInWithGoogle(context)
                    loading = false
                    res.onSuccess { onAuthenticated() }
                        .onFailure { errorMsg = it.message ?: "Google sign-in failed." }
                }
            },
            enabled = !loading,
            modifier = Modifier.fillMaxWidth().height(50.dp),
            shape = RoundedCornerShape(14.dp)
        ) {
            Text("Continue with Google", color = TextPrimary)
        }

        Spacer(modifier = Modifier.height(8.dp))
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            TextButton(onClick = { isRegister = !isRegister }) {
                Text(if (isRegister) "Have an account? Sign In" else "New here? Register")
            }
            TextButton(onClick = {
                if (email.isBlank()) {
                    errorMsg = "Enter your email above to receive a reset link."
                } else {
                    scope.launch {
                        authRepo.sendPasswordReset(email)
                            .onSuccess { infoMsg = "Password reset email sent." }
                            .onFailure { errorMsg = it.message }
                    }
                }
            }) {
                Text("Forgot password?")
            }
        }
        Spacer(modifier = Modifier.height(10.dp))
        TextButton(onClick = onContinueGuest, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text("Browse public jobs without signing in", color = TextMuted)
        }
    }
}

private fun formatApkSize(bytes: Long): String {
    if (bytes <= 0L) return "Unknown size"
    val mb = bytes.toDouble() / (1024.0 * 1024.0)
    return if (mb >= 1.0) String.format("%.2f MB", mb) else String.format("%.1f KB", bytes.toDouble() / 1024.0)
}

@Composable
fun UpdateGateScreen(
    release: LatestReleaseMeta,
    mandatory: Boolean,
    compatible: Boolean = true,
    incompatibilityReason: String? = null,
    progress: Float?,
    errorMsg: String?,
    onDownloadUpdate: () -> Unit,
    onDismissOptional: () -> Unit
) {
    // Non-dismissible when a compatible mandatory update is required
    BackHandler(enabled = mandatory && compatible) {
        // Intentionally swallow back navigation for mandatory updates
    }

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier.fillMaxSize().padding(28.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Box(
                modifier = Modifier
                    .size(72.dp)
                    .clip(RoundedCornerShape(20.dp))
                    .background(BrandLavenderSoft),
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.Rounded.SystemUpdate, contentDescription = null, tint = BrandViolet, modifier = Modifier.size(36.dp))
            }
            Spacer(modifier = Modifier.height(20.dp))
            Text(
                when {
                    !compatible -> "Update Incompatible"
                    mandatory -> "Required Update Available"
                    else -> "New Version Available"
                },
                style = MaterialTheme.typography.headlineMedium,
                textAlign = TextAlign.Center
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                "GovCareer v${release.versionName} (Build ${release.versionCode})",
                color = BrandViolet,
                fontWeight = FontWeight.SemiBold
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                "${formatApkSize(release.fileSizeBytes)} · ${release.supportedAndroid}",
                style = MaterialTheme.typography.bodySmall,
                color = TextMuted
            )
            if (mandatory && compatible) {
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    "This update is required because your installed version is older than the minimum supported build (${release.minSupportedVersionCode}). Your account, saved jobs, and application tracker stay intact.",
                    style = MaterialTheme.typography.bodySmall,
                    color = StatusError,
                    textAlign = TextAlign.Center
                )
            }
            Spacer(modifier = Modifier.height(14.dp))
            Text(release.releaseNotes, style = MaterialTheme.typography.bodyMedium, color = TextMuted, textAlign = TextAlign.Center)
            if (release.sha256.isNotBlank()) {
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    "SHA-256: ${release.sha256.take(18)}…",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted
                )
            }
            if (!compatible && !incompatibilityReason.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    incompatibilityReason,
                    color = StatusError,
                    style = MaterialTheme.typography.bodySmall,
                    textAlign = TextAlign.Center
                )
            }
            progress?.let {
                Spacer(modifier = Modifier.height(20.dp))
                LinearProgressIndicator(
                    progress = { it },
                    modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)),
                    color = BrandViolet,
                    trackColor = BorderSoft
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text("${(it * 100).toInt()}% downloaded…", style = MaterialTheme.typography.bodySmall)
            }
            errorMsg?.let {
                Spacer(modifier = Modifier.height(10.dp))
                Text(it, color = StatusError, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
            }
            Spacer(modifier = Modifier.height(24.dp))
            if (compatible) {
                Button(
                    onClick = onDownloadUpdate,
                    enabled = progress == null,
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = BrandViolet)
                ) {
                    Text(if (progress != null) "Downloading & Verifying…" else "Update Now")
                }
            }
            if (!mandatory || !compatible) {
                Spacer(modifier = Modifier.height(8.dp))
                TextButton(onClick = onDismissOptional) {
                    Text(if (!compatible) "Close" else "Later", color = TextMuted)
                }
            }
        }
    }
}
