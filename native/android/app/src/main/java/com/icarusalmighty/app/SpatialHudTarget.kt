package com.icarusalmighty.app

/** The bundled overlay never implicitly falls through to the separate Unity app. */
enum class SpatialHudTarget {
    BUNDLED,
    COMPANION;

    /** The separate telemetry handoff stays unavailable while its foreground service is excluded. */
    fun isAvailable(companionTelemetryEnabled: Boolean): Boolean =
        this == BUNDLED || companionTelemetryEnabled

    companion object {
        fun parse(value: String): SpatialHudTarget? = when (value.trim().lowercase()) {
            "", "bundled" -> BUNDLED
            "companion" -> COMPANION
            else -> null
        }
    }
}
