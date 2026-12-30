package in.govcareer.app.data.repository

import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthInvalidCredentialsException
import com.google.firebase.auth.FirebaseAuthInvalidUserException
import com.google.firebase.auth.FirebaseAuthUserCollisionException
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.UserProfileChangeRequest
import in.govcareer.app.R
import kotlinx.coroutines.tasks.await

class AuthRepository {
    private val auth: FirebaseAuth get() = FirebaseAuth.getInstance()

    val currentUser: FirebaseUser? get() = runCatching { auth.currentUser }.getOrNull()

    fun observeAuthState(onChanged: (FirebaseUser?) -> Unit): FirebaseAuth.AuthStateListener {
        val listener = FirebaseAuth.AuthStateListener { firebaseAuth ->
            onChanged(firebaseAuth.currentUser)
        }
        runCatching { auth.addAuthStateListener(listener) }
        return listener
    }

    fun removeAuthStateListener(listener: FirebaseAuth.AuthStateListener) {
        runCatching { auth.removeAuthStateListener(listener) }
    }

    suspend fun refreshIdToken(): String? = runCatching {
        auth.currentUser?.getIdToken(true)?.await()?.token
    }.getOrNull()

    suspend fun signInWithEmail(email: String, password: String): Result<FirebaseUser> = runCatching {
        val res = auth.signInWithEmailAndPassword(email.trim(), password).await()
        res.user ?: error("Sign-in did not return an account.")
    }.recoverCatching { throw IllegalStateException(friendlyError(it), it) }

    suspend fun registerWithEmail(name: String, email: String, password: String): Result<FirebaseUser> = runCatching {
        val res = auth.createUserWithEmailAndPassword(email.trim(), password).await()
        val user = res.user ?: error("Registration failed.")
        if (name.isNotBlank()) {
            user.updateProfile(UserProfileChangeRequest.Builder().setDisplayName(name.trim()).build()).await()
        }
        user.sendEmailVerification().await()
        user
    }.recoverCatching { throw IllegalStateException(friendlyError(it), it) }

    suspend fun resendEmailVerification(): Result<Unit> = runCatching {
        val user = auth.currentUser ?: error("Sign in required.")
        user.sendEmailVerification().await()
        Unit
    }

    suspend fun sendPasswordReset(email: String): Result<Unit> = runCatching {
        auth.sendPasswordResetEmail(email.trim()).await()
        Unit
    }.recoverCatching { throw IllegalStateException(friendlyError(it), it) }

    suspend fun signInWithGoogle(context: Context): Result<FirebaseUser> = runCatching {
        val webClientId = context.getString(R.string.web_client_id)
        require(webClientId.isNotBlank() && !webClientId.startsWith("REPLACE_")) {
            "Configure web_client_id in res/values/strings.xml with the Firebase Web OAuth Client ID."
        }
        val credentialManager = CredentialManager.create(context)
        val googleIdOption = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(webClientId)
            .build()
        val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleIdOption)
            .build()
        val result = credentialManager.getCredential(context, request)
        val googleCred = GoogleIdTokenCredential.createFrom(result.credential.data)
        val firebaseCred = GoogleAuthProvider.getCredential(googleCred.idToken, null)
        val res = auth.signInWithCredential(firebaseCred).await()
        res.user ?: error("Google sign-in failed.")
    }.recoverCatching { throw IllegalStateException(friendlyError(it), it) }

    fun signOut() {
        runCatching { auth.signOut() }
    }

    private fun friendlyError(err: Throwable): String {
        return when (err) {
            is FirebaseAuthInvalidUserException -> "No account found with this email address."
            is FirebaseAuthInvalidCredentialsException -> "Incorrect email address or password."
            is FirebaseAuthUserCollisionException -> "An account already exists for this email. Sign in instead."
            else -> err.message ?: "Authentication error. Please try again."
        }
    }
}
