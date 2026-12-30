package in.govcareer.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val BrandViolet = Color(0xFF7050D8)
val BrandVioletBright = Color(0xFF8565F5)
val BrandLavender = Color(0xFFB69AFF)
val BrandLavenderSoft = Color(0xFFF3EEFF)
val SurfaceBg = Color(0xFFFAF9FD)
val SurfaceCard = Color(0xFFFFFFFF)
val BorderSoft = Color(0xFFD9C8FF)
val TextPrimary = Color(0xFF211B35)
val TextMuted = Color(0xFF77718B)
val StatusSuccess = Color(0xFF15803D)
val StatusWarning = Color(0xFFB45309)
val StatusError = Color(0xFFB91C1C)

private val GovCareerLightColors = lightColorScheme(
    primary = BrandViolet,
    onPrimary = Color.White,
    primaryContainer = BrandLavenderSoft,
    onPrimaryContainer = TextPrimary,
    secondary = BrandVioletBright,
    onSecondary = Color.White,
    tertiary = BrandLavender,
    background = SurfaceBg,
    onBackground = TextPrimary,
    surface = SurfaceCard,
    onSurface = TextPrimary,
    surfaceVariant = BrandLavenderSoft,
    onSurfaceVariant = TextMuted,
    outline = BorderSoft,
    error = StatusError,
    onError = Color.White
)

private val GovCareerTypography = Typography(
    displaySmall = TextStyle(fontWeight = FontWeight.ExtraBold, fontSize = 30.sp, lineHeight = 36.sp, color = TextPrimary),
    headlineMedium = TextStyle(fontWeight = FontWeight.Bold, fontSize = 24.sp, lineHeight = 30.sp, color = TextPrimary),
    titleLarge = TextStyle(fontWeight = FontWeight.Bold, fontSize = 19.sp, lineHeight = 25.sp, color = TextPrimary),
    titleMedium = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 21.sp, color = TextPrimary),
    bodyMedium = TextStyle(fontWeight = FontWeight.Normal, fontSize = 14.sp, lineHeight = 20.sp, color = TextPrimary),
    bodySmall = TextStyle(fontWeight = FontWeight.Normal, fontSize = 12.sp, lineHeight = 17.sp, color = TextMuted),
    labelMedium = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 12.sp, lineHeight = 16.sp)
)

@Composable
fun GovCareerTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = GovCareerLightColors,
        typography = GovCareerTypography,
        content = content
    )
}
