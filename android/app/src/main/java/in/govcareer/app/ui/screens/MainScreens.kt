package in.govcareer.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.OpenInBrowser
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import in.govcareer.app.BuildConfig
import in.govcareer.app.data.model.ApplicationItem
import in.govcareer.app.data.model.EligibilityStatus
import in.govcareer.app.data.model.ExamEvent
import in.govcareer.app.data.model.Recruitment
import in.govcareer.app.data.model.SavedJob
import in.govcareer.app.data.model.UserProfile
import in.govcareer.app.data.model.WebsiteAnnouncement
import in.govcareer.app.domain.EligibilityEngine
import in.govcareer.app.ui.theme.BorderSoft
import in.govcareer.app.ui.theme.BrandLavenderSoft
import in.govcareer.app.ui.theme.BrandViolet
import in.govcareer.app.ui.theme.BrandVioletBright
import in.govcareer.app.ui.theme.StatusError
import in.govcareer.app.ui.theme.StatusSuccess
import in.govcareer.app.ui.theme.StatusWarning
import in.govcareer.app.ui.theme.TextMuted
import in.govcareer.app.ui.theme.TextPrimary

@Composable
fun RecruitmentCard(
    rec: Recruitment,
    saved: Boolean,
    onOpen: () -> Unit,
    onToggleSave: () -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth().clickable(onClick = onOpen),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Top) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(rec.orgName.ifBlank { rec.category }, style = MaterialTheme.typography.labelMedium, color = BrandViolet)
                    Spacer(modifier = Modifier.height(3.dp))
                    Text(rec.title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                IconButton(onClick = onToggleSave) {
                    Icon(
                        if (saved) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                        contentDescription = if (saved) "Remove saved job" else "Save job",
                        tint = if (saved) BrandViolet else TextMuted
                    )
                }
            }
            Spacer(modifier = Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                if (rec.vacancies > 0) {
                    Text("${rec.vacancies} vacancies", style = MaterialTheme.typography.bodySmall, color = TextPrimary, fontWeight = FontWeight.Medium)
                }
                val deadline = rec.effectiveDeadline.ifBlank { rec.deadline }
                if (deadline.isNotBlank()) {
                    Text("Last date: $deadline", style = MaterialTheme.typography.bodySmall, color = TextMuted)
                }
            }
            if (rec.minQualification.isNotBlank()) {
                Spacer(modifier = Modifier.height(4.dp))
                Text("${rec.category} · ${rec.minQualification}", style = MaterialTheme.typography.bodySmall, color = TextMuted)
            }
        }
    }
}

@Composable
fun HomeScreen(
    recruitments: List<Recruitment>,
    announcements: List<WebsiteAnnouncement>,
    savedIds: Set<String>,
    isOfflineCache: Boolean,
    lastSyncedAt: String?,
    onRefresh: () -> Unit,
    onOpenRecruitment: (Recruitment) -> Unit,
    onToggleSave: (Recruitment) -> Unit,
    onExploreCategory: (String) -> Unit
) {
    val active = remember(recruitments) { recruitments.filter { !it.isArchived } }
    val sectors = listOf("Central Govt", "State Govt", "UPSC", "SSC", "Railways", "Banking", "Defence", "PSU", "Engineering", "Internships")

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(24.dp))
                    .background(Brush.linearGradient(listOf(BrandViolet, BrandVioletBright)))
                    .padding(20.dp)
            ) {
                Column {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("GovCareer", style = MaterialTheme.typography.titleLarge, color = Color.White)
                        IconButton(onClick = onRefresh) {
                            Icon(Icons.Rounded.Refresh, contentDescription = "Refresh", tint = Color.White)
                        }
                    }
                    Text("Every Opportunity. One Platform.", style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.9f))
                    Spacer(modifier = Modifier.height(14.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(modifier = Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.16f)).padding(12.dp)) {
                            Text("${active.size}", style = MaterialTheme.typography.titleLarge, color = Color.White)
                            Text("Active Notices", style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.85f))
                        }
                        Column(modifier = Modifier.weight(1f).clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.16f)).padding(12.dp)) {
                            Text("${recruitments.size - active.size}", style = MaterialTheme.typography.titleLarge, color = Color.White)
                            Text("Archived", style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.85f))
                        }
                    }
                }
            }
        }

        if (isOfflineCache) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFFEF3C7)), shape = RoundedCornerShape(14.dp)) {
                    Row(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.CloudOff, contentDescription = null, tint = StatusWarning, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            "Offline cache active${lastSyncedAt?.let { " · Synced ${it.take(10)}" } ?: ""}",
                            style = MaterialTheme.typography.bodySmall,
                            color = StatusWarning
                        )
                    }
                }
            }
        }

        items(announcements.take(2)) { ann ->
            Card(colors = CardDefaults.cardColors(containerColor = BrandLavenderSoft), shape = RoundedCornerShape(16.dp)) {
                Column(modifier = Modifier.fillMaxWidth().padding(14.dp)) {
                    Text(ann.title, style = MaterialTheme.typography.labelMedium, color = BrandViolet)
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(ann.message, style = MaterialTheme.typography.bodySmall, color = TextPrimary)
                }
            }
        }

        item {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(sectors) { sector ->
                    FilterChip(selected = false, onClick = { onExploreCategory(sector) }, label = { Text(sector) })
                }
            }
        }

        item {
            Text("Latest Verified Opportunities", style = MaterialTheme.typography.titleLarge)
        }

        items(active.take(20), key = { it.id }) { rec ->
            RecruitmentCard(
                rec = rec,
                saved = savedIds.contains(rec.id),
                onOpen = { onOpenRecruitment(rec) },
                onToggleSave = { onToggleSave(rec) }
            )
        }

        if (active.isEmpty()) {
            item {
                Text(
                    "No active opportunities loaded yet. Pull to refresh when connected to the GovCareer backend.",
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(vertical = 24.dp)
                )
            }
        }
    }
}

@Composable
fun ExploreScreen(
    recruitments: List<Recruitment>,
    initialQuery: String,
    savedIds: Set<String>,
    onOpenRecruitment: (Recruitment) -> Unit,
    onToggleSave: (Recruitment) -> Unit
) {
    var query by remember(initialQuery) { mutableStateOf(initialQuery) }
    var includeArchived by remember { mutableStateOf(false) }

    val filtered = remember(recruitments, query, includeArchived) {
        recruitments.filter { r ->
            (includeArchived || !r.isArchived) &&
                (query.isBlank() ||
                    listOf(r.title, r.orgName, r.category, r.state, r.minQualification)
                        .any { it.contains(query, ignoreCase = true) })
        }
    }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            leadingIcon = { Icon(Icons.Rounded.Search, contentDescription = null) },
            placeholder = { Text("Search post, organisation, state, exam…") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )
        Spacer(modifier = Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(
                selected = !includeArchived,
                onClick = { includeArchived = false },
                label = { Text("Active Only") }
            )
            FilterChip(
                selected = includeArchived,
                onClick = { includeArchived = true },
                label = { Text("Include Archived") }
            )
            Spacer(modifier = Modifier.weight(1f))
            Text("${filtered.size} found", style = MaterialTheme.typography.bodySmall)
        }
        Spacer(modifier = Modifier.height(8.dp))
        LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            items(filtered, key = { it.id }) { rec ->
                RecruitmentCard(
                    rec = rec,
                    saved = savedIds.contains(rec.id),
                    onOpen = { onOpenRecruitment(rec) },
                    onToggleSave = { onToggleSave(rec) }
                )
            }
        }
    }
}

@Composable
fun JobDetailScreen(
    rec: Recruitment,
    profile: UserProfile,
    saved: Boolean,
    onBack: () -> Unit,
    onToggleSave: () -> Unit,
    onTrackApplication: () -> Unit
) {
    val context = LocalContext.current
    val eligibility = remember(profile, rec) { EligibilityEngine.evaluate(profile, rec) }
    val statusColor = when (eligibility.status) {
        EligibilityStatus.ELIGIBLE -> StatusSuccess
        EligibilityStatus.POTENTIALLY_ELIGIBLE -> StatusWarning
        EligibilityStatus.NOT_ELIGIBLE -> StatusError
        EligibilityStatus.INSUFFICIENT_INFO -> BrandViolet
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.Rounded.ArrowBack, contentDescription = "Back") }
                Text("Official Notification", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                IconButton(onClick = onToggleSave) {
                    Icon(if (saved) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder, contentDescription = "Save", tint = BrandViolet)
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(20.dp)) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(rec.orgName, color = BrandViolet, style = MaterialTheme.typography.labelMedium)
                    Text(rec.title, style = MaterialTheme.typography.headlineMedium)
                    if (rec.advtNo.isNotBlank()) Text("Advt No: ${rec.advtNo}", style = MaterialTheme.typography.bodySmall)
                    Spacer(modifier = Modifier.height(6.dp))
                    Text("Category: ${rec.category} · ${rec.state}", style = MaterialTheme.typography.bodyMedium)
                    if (rec.vacancies > 0) Text("Vacancies: ${rec.vacancies}", style = MaterialTheme.typography.bodyMedium)
                    if (rec.effectiveDeadline.isNotBlank() || rec.deadline.isNotBlank()) {
                        Text("Closing Date (IST): ${rec.effectiveDeadline.ifBlank { rec.deadline }}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                    }
                    if (rec.salaryLabel.isNotBlank()) Text("Pay: ${rec.salaryLabel}", style = MaterialTheme.typography.bodyMedium)
                    if (rec.applicationFee.isNotBlank()) Text("Fee: ${rec.applicationFee}", style = MaterialTheme.typography.bodyMedium)
                    if (rec.selectionProcess.isNotBlank()) Text("Selection: ${rec.selectionProcess}", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = BrandLavenderSoft), shape = RoundedCornerShape(20.dp)) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Deterministic Eligibility Check", style = MaterialTheme.typography.titleMedium)
                    Text(eligibility.summary, color = statusColor, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                    eligibility.checks.forEach { check ->
                        val mark = when (check.passed) { true -> "✓"; false -> "✗"; null -> "•" }
                        Text("$mark ${check.criterion}: ${check.detail}", style = MaterialTheme.typography.bodySmall, color = TextPrimary)
                    }
                    Text(eligibility.disclaimer, style = MaterialTheme.typography.bodySmall, color = TextMuted)
                }
            }
        }
        item {
            val applyUrl = rec.officialApplyUrl.ifBlank { rec.officialPageUrl }
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (applyUrl.startsWith("http")) {
                    Button(
                        onClick = { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(applyUrl))) },
                        modifier = Modifier.fillMaxWidth().height(50.dp),
                        shape = RoundedCornerShape(14.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = BrandViolet)
                    ) {
                        Icon(Icons.Rounded.OpenInBrowser, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Open Official Apply Portal")
                    }
                }
                if (rec.officialPdfUrl.startsWith("http")) {
                    OutlinedButton(
                        onClick = { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(rec.officialPdfUrl))) },
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                        shape = RoundedCornerShape(14.dp)
                    ) { Text("Download Official Notification PDF") }
                }
                OutlinedButton(
                    onClick = onTrackApplication,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(14.dp)
                ) { Text("Add to Application Tracker") }
            }
        }
    }
}

@Composable
fun SavedTrackerScreen(
    signedIn: Boolean,
    savedJobs: List<SavedJob>,
    applications: List<ApplicationItem>,
    onGoLogin: () -> Unit
) {
    if (!signedIn) {
        Column(modifier = Modifier.fillMaxSize().padding(28.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
            Text("Sign in to sync Saved Jobs & Applications", style = MaterialTheme.typography.titleLarge)
            Spacer(modifier = Modifier.height(10.dp))
            Button(onClick = onGoLogin, colors = ButtonDefaults.buttonColors(containerColor = BrandViolet)) {
                Text("Sign In")
            }
        }
        return
    }
    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { Text("Saved Jobs (${savedJobs.size})", style = MaterialTheme.typography.titleLarge) }
        items(savedJobs, key = { it.recId }) { s ->
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                Column(modifier = Modifier.fillMaxWidth().padding(14.dp)) {
                    Text(s.orgName, color = BrandViolet, style = MaterialTheme.typography.labelMedium)
                    Text(s.title, style = MaterialTheme.typography.titleMedium)
                    if (s.deadline.isNotBlank()) Text("Deadline: ${s.deadline}", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        item { Spacer(modifier = Modifier.height(8.dp)); Text("Application Tracker (${applications.size})", style = MaterialTheme.typography.titleLarge) }
        items(applications, key = { it.id }) { a ->
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                Row(modifier = Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(a.title, style = MaterialTheme.typography.titleMedium)
                        Text(a.orgName, style = MaterialTheme.typography.bodySmall)
                    }
                    Text(a.status.replaceFirstChar { it.uppercase() }, color = BrandViolet, style = MaterialTheme.typography.labelMedium)
                }
            }
        }
    }
}

@Composable
fun ExamsResultsScreen(events: List<ExamEvent>) {
    val context = LocalContext.current
    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { Text("Exams, Admit Cards & Results", style = MaterialTheme.typography.headlineMedium) }
        items(events, key = { it.id }) { ev ->
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                Column(modifier = Modifier.fillMaxWidth().padding(16.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.CalendarMonth, contentDescription = null, tint = BrandViolet, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("${ev.orgName} · ${ev.type.replace("_", " ").uppercase()}", style = MaterialTheme.typography.labelMedium, color = BrandViolet)
                    }
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(ev.title, style = MaterialTheme.typography.titleMedium)
                    Text("Date: ${ev.eventDate}", style = MaterialTheme.typography.bodySmall)
                    if (ev.officialUrl.startsWith("http")) {
                        TextButton(onClick = { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(ev.officialUrl))) }) {
                            Text("Open Official Link")
                        }
                    }
                }
            }
        }
        if (events.isEmpty()) {
            item { Text("No exam calendar entries synced yet.", style = MaterialTheme.typography.bodySmall) }
        }
    }
}

@Composable
fun ProfileSettingsScreen(
    profile: UserProfile,
    signedIn: Boolean,
    lastSyncedAt: String?,
    onSaveProfile: (UserProfile) -> Unit,
    onCheckUpdate: () -> Unit,
    onSignIn: () -> Unit,
    onSignOut: () -> Unit
) {
    var qual by remember(profile.highestQualification) { mutableStateOf(profile.highestQualification) }
    var dob by remember(profile.dob) { mutableStateOf(profile.dob) }
    var category by remember(profile.category) { mutableStateOf(profile.category) }
    var domicile by remember(profile.domicileState) { mutableStateOf(profile.domicileState) }

    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Text("Profile & Settings", style = MaterialTheme.typography.headlineMedium)
            if (signedIn) {
                Text(profile.email, style = MaterialTheme.typography.bodySmall, color = BrandViolet)
            }
        }
        if (!signedIn) {
            item {
                Button(onClick = onSignIn, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = BrandViolet)) {
                    Text("Sign In to Sync Across Devices")
                }
            }
        } else {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp)) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Eligibility Profile", style = MaterialTheme.typography.titleMedium)
                        OutlinedTextField(value = qual, onValueChange = { qual = it }, label = { Text("Qualification (e.g. Graduate, B.Tech, 12th)") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = dob, onValueChange = { dob = it }, label = { Text("Date of Birth (YYYY-MM-DD)") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = category, onValueChange = { category = it }, label = { Text("Category (UR/EWS/OBC/SC/ST/PwBD)") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = domicile, onValueChange = { domicile = it }, label = { Text("State / UT Domicile") }, modifier = Modifier.fillMaxWidth())
                        Button(
                            onClick = { onSaveProfile(profile.copy(highestQualification = qual, dob = dob, category = category, domicileState = domicile)) },
                            modifier = Modifier.fillMaxWidth(),
                            colors = ButtonDefaults.buttonColors(containerColor = BrandViolet)
                        ) { Text("Save Profile to Cloud") }
                    }
                }
            }
        }
        item {
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(18.dp)) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("App Version & Sync", style = MaterialTheme.typography.titleMedium)
                    Text("GovCareer Android v${BuildConfig.VERSION_NAME} (code ${BuildConfig.VERSION_CODE})", style = MaterialTheme.typography.bodySmall)
                    Text("Backend: ${BuildConfig.API_BASE_URL}", style = MaterialTheme.typography.bodySmall)
                    lastSyncedAt?.let { Text("Last synced: ${it.take(19)}", style = MaterialTheme.typography.bodySmall) }
                    OutlinedButton(onClick = onCheckUpdate, modifier = Modifier.fillMaxWidth()) {
                        Text("Check for App Updates")
                    }
                }
            }
        }
        if (signedIn) {
            item {
                OutlinedButton(
                    onClick = onSignOut,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Icon(Icons.Rounded.Logout, contentDescription = null, tint = StatusError, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Sign Out", color = StatusError)
                }
            }
        }
    }
}
