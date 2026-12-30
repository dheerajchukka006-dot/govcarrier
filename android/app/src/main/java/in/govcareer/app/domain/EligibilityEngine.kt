package in.govcareer.app.domain

import in.govcareer.app.data.model.EligibilityCheckItem
import in.govcareer.app.data.model.EligibilityResult
import in.govcareer.app.data.model.EligibilityStatus
import in.govcareer.app.data.model.Recruitment
import in.govcareer.app.data.model.UserProfile
import java.time.LocalDate
import java.time.Period

object EligibilityEngine {
    private val categoryRelaxation = mapOf(
        "UR" to 0,
        "EWS" to 0,
        "OBC" to 3,
        "SC" to 5,
        "ST" to 5,
        "PwBD" to 10
    )

    private fun qualificationRank(raw: String?): Double? {
        if (raw.isNullOrBlank()) return null
        val q = raw.lowercase()
        return when {
            q.contains("phd") || q.contains("doctor") -> 7.0
            q.contains("post") || q.contains("m.tech") || q.contains("m.sc") || q.contains("mba") -> 6.0
            q.contains("b.tech") || q.contains("b.e") || q.contains("engineer") -> 5.5
            q.contains("mbbs") || q.contains("nurs") || q.contains("pharm") -> 5.5
            q.contains("llb") || q.contains("law") -> 5.5
            q.contains("grad") || q.contains("degree") || q.contains("bachelor") -> 5.0
            q.contains("diploma") || q.contains("polytechnic") -> 4.0
            q.contains("iti") || q.contains("vocational") -> 3.5
            q.contains("12") || q.contains("inter") || q.contains("hsc") -> 3.0
            q.contains("10") || q.contains("matric") || q.contains("ssc") -> 2.0
            q.contains("8") -> 1.0
            else -> null
        }
    }

    private fun ageOnDate(dobIso: String, cutoffIso: String): Int? {
        return runCatching {
            val dob = LocalDate.parse(dobIso.take(10))
            val ref = if (cutoffIso.length >= 10) LocalDate.parse(cutoffIso.take(10)) else LocalDate.now()
            Period.between(dob, ref).years
        }.getOrNull()
    }

    fun evaluate(profile: UserProfile, rec: Recruitment): EligibilityResult {
        val checks = mutableListOf<EligibilityCheckItem>()
        val missing = mutableListOf<String>()
        var hasFailure = false
        var hasWarning = false

        val reqRank = qualificationRank(rec.minQualification)
        val candRank = qualificationRank(profile.highestQualification)
        if (reqRank != null) {
            when {
                candRank == null -> {
                    missing.add("Highest qualification")
                    checks.add(
                        EligibilityCheckItem(
                            "Educational qualification",
                            null,
                            "Requires ${rec.minQualification}. Update your profile to verify."
                        )
                    )
                }
                candRank >= reqRank -> {
                    checks.add(
                        EligibilityCheckItem(
                            "Educational qualification",
                            true,
                            "${profile.highestQualification} meets minimum ${rec.minQualification}."
                        )
                    )
                }
                else -> {
                    hasFailure = true
                    checks.add(
                        EligibilityCheckItem(
                            "Educational qualification",
                            false,
                            "Requires ${rec.minQualification}; profile shows ${profile.highestQualification}."
                        )
                    )
                }
            }
        } else {
            hasWarning = true
            checks.add(
                EligibilityCheckItem(
                    "Educational qualification",
                    null,
                    rec.qualificationDetail.ifBlank { "Verify stream/degree requirement in the official PDF." }
                )
            )
        }

        if (rec.minMarksPercent > 0) {
            val marks = profile.marksPercent
            when {
                marks == null -> {
                    missing.add("Percentage / marks")
                    checks.add(
                        EligibilityCheckItem(
                            "Minimum marks",
                            null,
                            "Requires ${rec.minMarksPercent}%. Add marks % in profile."
                        )
                    )
                }
                marks >= rec.minMarksPercent -> {
                    checks.add(
                        EligibilityCheckItem(
                            "Minimum marks",
                            true,
                            "$marks% meets required ${rec.minMarksPercent}%."
                        )
                    )
                }
                else -> {
                    hasFailure = true
                    checks.add(
                        EligibilityCheckItem(
                            "Minimum marks",
                            false,
                            "$marks% is below required ${rec.minMarksPercent}%."
                        )
                    )
                }
            }
        }

        if (rec.minAge != null || rec.maxAge != null) {
            val age = if (profile.dob.isNotBlank()) ageOnDate(profile.dob, rec.ageCutoffDate) else null
            val relaxation = categoryRelaxation[profile.category] ?: 0
            val minAge = rec.minAge ?: 14
            val effectiveMax = (rec.maxAge ?: 100) + relaxation
            when {
                age == null -> {
                    missing.add("Date of birth")
                    checks.add(
                        EligibilityCheckItem(
                            "Age limit",
                            null,
                            "Age ${rec.minAge ?: "—"} to ${rec.maxAge ?: "—"} yrs (check cutoff)."
                        )
                    )
                }
                age in minAge..effectiveMax -> {
                    checks.add(
                        EligibilityCheckItem(
                            "Age limit",
                            true,
                            "Age $age yrs is within $minAge–$effectiveMax yrs."
                        )
                    )
                }
                else -> {
                    hasFailure = true
                    checks.add(
                        EligibilityCheckItem(
                            "Age limit",
                            false,
                            "Age $age yrs is outside $minAge–$effectiveMax yrs."
                        )
                    )
                }
            }
        }

        if (rec.experienceYears > 0) {
            if (profile.experienceYears >= rec.experienceYears) {
                checks.add(
                    EligibilityCheckItem(
                        "Experience",
                        true,
                        "${profile.experienceYears} yrs meets minimum ${rec.experienceYears} yrs."
                    )
                )
            } else {
                hasFailure = true
                checks.add(
                    EligibilityCheckItem(
                        "Experience",
                        false,
                        "Requires ${rec.experienceYears} yrs; profile shows ${profile.experienceYears} yrs."
                    )
                )
            }
        }

        val (status, summary) = when {
            hasFailure -> EligibilityStatus.NOT_ELIGIBLE to "Not eligible — one or more mandatory criteria are not met."
            missing.isNotEmpty() -> EligibilityStatus.INSUFFICIENT_INFO to "Insufficient information — add ${missing.joinToString(", ")}."
            hasWarning -> EligibilityStatus.POTENTIALLY_ELIGIBLE to "Potentially eligible — verify official notification PDF for stream/physical rules."
            else -> EligibilityStatus.ELIGIBLE to "Eligible (preliminary) — meets all recorded structured criteria."
        }

        return EligibilityResult(
            status = status,
            summary = summary,
            checks = checks,
            missingFields = missing,
            disclaimer = "Deterministic preliminary check only. Final eligibility is strictly determined by the recruiting authority."
        )
    }
}
