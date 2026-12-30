package in.govcareer.app.data.remote

import com.google.firebase.auth.FirebaseAuth
import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import in.govcareer.app.BuildConfig
import in.govcareer.app.data.model.AnnouncementsResponse
import in.govcareer.app.data.model.AppVersionResponse
import in.govcareer.app.data.model.DeviceRegistrationRequest
import in.govcareer.app.data.model.ExamsResponse
import in.govcareer.app.data.model.OpportunitiesResponse
import in.govcareer.app.data.model.SourcesResponse
import in.govcareer.app.data.model.SyncManifest
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.ResponseBody
import retrofit2.Retrofit
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Query
import retrofit2.http.Streaming
import retrofit2.http.Url
import java.util.concurrent.TimeUnit

interface GovCareerApi {
    @GET("api/opportunities")
    suspend fun getOpportunities(
        @Query("includeArchived") includeArchived: Boolean = true,
        @Query("category") category: String? = null,
        @Query("state") state: String? = null,
        @Query("search") search: String? = null
    ): OpportunitiesResponse

    @GET("api/upstream/sources")
    suspend fun getSources(): SourcesResponse

    @GET("api/upstream/exams")
    suspend fun getExams(): ExamsResponse

    @GET("api/app/sync/manifest")
    suspend fun getSyncManifest(): SyncManifest

    @GET("api/app/version")
    suspend fun getAppVersion(@Query("refresh") refresh: Int = 1): AppVersionResponse

    @GET("api/content/announcements")
    suspend fun getAnnouncements(): AnnouncementsResponse

    @POST("api/notifications/register-device")
    suspend fun registerDevice(@Body request: DeviceRegistrationRequest)

    @POST("api/notifications/unregister-device")
    suspend fun unregisterDevice(@Body request: Map<String, String>)

    @Streaming
    @GET
    suspend fun downloadFile(@Url fullUrl: String): ResponseBody
}

object ApiClient {
    val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        isLenient = true
    }

    private val authInterceptor = Interceptor { chain ->
        val original = chain.request()
        val path = original.url.encodedPath
        val builder = original.newBuilder()
        if (
            path.contains("/notifications/register-device") ||
            path.contains("/notifications/unregister-device") ||
            path.contains("/admin/")
        ) {
            val user = runCatching { FirebaseAuth.getInstance().currentUser }.getOrNull()
            if (user != null) {
                val token = runCatching {
                    runBlocking { user.getIdToken(false).await().token }
                }.getOrNull()
                if (!token.isNullOrBlank()) {
                    builder.header("Authorization", "Bearer $token")
                }
            }
        }
        chain.proceed(builder.build())
    }

    val okHttpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .writeTimeout(25, TimeUnit.SECONDS)
            .addInterceptor(authInterceptor)
            .build()
    }

    val api: GovCareerApi by lazy {
        val baseUrl = BuildConfig.API_BASE_URL.let { if (it.endsWith("/")) it else "$it/" }
        Retrofit.Builder()
            .baseUrl(baseUrl)
            .client(okHttpClient)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(GovCareerApi::class.java)
    }

    fun resolveAbsoluteUrl(relativePath: String): String {
        if (relativePath.startsWith("http://") || relativePath.startsWith("https://")) {
            return relativePath
        }
        val base = BuildConfig.API_BASE_URL.trimEnd('/')
        val clean = if (relativePath.startsWith("/")) relativePath else "/$relativePath"
        return "$base$clean"
    }
}
