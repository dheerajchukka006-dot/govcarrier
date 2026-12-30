package in.govcareer.app.data.repository

import com.google.firebase.FirebaseApp
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import in.govcareer.app.BuildConfig
import in.govcareer.app.data.model.ApplicationItem
import in.govcareer.app.data.model.Recruitment
import in.govcareer.app.data.model.SavedJob
import in.govcareer.app.data.model.UserProfile
import kotlinx.coroutines.tasks.await

class UserSyncRepository {
    private val db: FirebaseFirestore?
        get() = runCatching {
            FirebaseFirestore.getInstance(FirebaseApp.getInstance(), BuildConfig.FIRESTORE_DATABASE_ID)
        }.getOrNull()

    suspend fun loadProfile(uid: String): UserProfile? {
        val firestore = db ?: return null
        val snap = runCatching { firestore.collection("users").document(uid).get().await() }.getOrNull()
            ?: return null
        if (!snap.exists()) return null
        return UserProfile(
            uid = uid,
            displayName = snap.getString("displayName") ?: "",
            email = snap.getString("email") ?: "",
            dob = snap.getString("dob") ?: "",
            category = snap.getString("category") ?: "UR",
            highestQualification = snap.getString("highestQualification") ?: "",
            stream = snap.getString("stream") ?: "",
            marksPercent = snap.getDouble("marksPercent"),
            experienceYears = snap.getDouble("experienceYears") ?: 0.0,
            domicileState = snap.getString("domicileState") ?: "All India",
            role = snap.getString("role") ?: "candidate"
        )
    }

    suspend fun saveProfile(profile: UserProfile): Result<Unit> = runCatching {
        val firestore = db ?: error("Firebase is not initialized.")
        val data = hashMapOf<String, Any?>(
            "uid" to profile.uid,
            "displayName" to profile.displayName,
            "email" to profile.email,
            "dob" to profile.dob,
            "category" to profile.category,
            "highestQualification" to profile.highestQualification,
            "stream" to profile.stream,
            "marksPercent" to profile.marksPercent,
            "experienceYears" to profile.experienceYears,
            "domicileState" to profile.domicileState,
            "updatedAt" to FieldValue.serverTimestamp()
        )
        firestore.collection("users").document(profile.uid).set(data, SetOptions.merge()).await()
    }

    suspend fun fetchSavedJobs(uid: String): List<SavedJob> {
        val firestore = db ?: return emptyList()
        val snap = runCatching {
            firestore.collection("users").document(uid).collection("savedJobs").get().await()
        }.getOrNull() ?: return emptyList()
        return snap.documents.map { doc ->
            SavedJob(
                recId = doc.getString("recId") ?: doc.id,
                title = doc.getString("title") ?: "",
                orgName = doc.getString("orgName") ?: "",
                category = doc.getString("category") ?: "",
                deadline = doc.getString("deadline") ?: ""
            )
        }
    }

    suspend fun toggleSaveJob(uid: String, rec: Recruitment, currentlySaved: Boolean): Result<Boolean> = runCatching {
        val firestore = db ?: error("Firebase is not initialized.")
        val ref = firestore.collection("users").document(uid).collection("savedJobs").document(rec.id)
        if (currentlySaved) {
            ref.delete().await()
            false
        } else {
            val data = mapOf(
                "recId" to rec.id,
                "userId" to uid,
                "title" to rec.title,
                "orgName" to rec.orgName,
                "category" to rec.category,
                "deadline" to rec.effectiveDeadline.ifBlank { rec.deadline },
                "savedAt" to FieldValue.serverTimestamp()
            )
            ref.set(data, SetOptions.merge()).await()
            true
        }
    }

    suspend fun fetchApplications(uid: String): List<ApplicationItem> {
        val firestore = db ?: return emptyList()
        val snap = runCatching {
            firestore.collection("users").document(uid).collection("applications").get().await()
        }.getOrNull() ?: return emptyList()
        return snap.documents.map { doc ->
            ApplicationItem(
                id = doc.id,
                recId = doc.getString("recId") ?: "",
                title = doc.getString("title") ?: "",
                orgName = doc.getString("orgName") ?: "",
                status = doc.getString("status") ?: "interested",
                deadline = doc.getString("deadline") ?: "",
                notes = doc.getString("notes") ?: ""
            )
        }
    }

    suspend fun trackApplication(uid: String, rec: Recruitment): Result<Unit> = runCatching {
        val firestore = db ?: error("Firebase is not initialized.")
        val data = mapOf(
            "recId" to rec.id,
            "userId" to uid,
            "title" to rec.title,
            "orgName" to rec.orgName,
            "status" to "interested",
            "deadline" to rec.effectiveDeadline.ifBlank { rec.deadline },
            "updatedAt" to FieldValue.serverTimestamp()
        )
        firestore.collection("users").document(uid).collection("applications")
            .document(rec.id).set(data, SetOptions.merge()).await()
    }
}
