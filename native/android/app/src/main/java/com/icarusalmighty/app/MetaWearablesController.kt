package com.icarusalmighty.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * Crash-safe optional-integration boundary.
 *
 * MainActivity already routes `meta_*` actions here. 1.4.4 uses that stable dispatch path
 * as a compatibility transport for both independent wearable toggles and phone Driving Mode
 * GPS so the large native bridge does not need a risky rewrite. User-facing settings remain
 * provider-specific and location remains a core phone capability, not a Meta dependency.
 *
 * Meta DAT stays startup-guarded until device validation is complete. XREAL is constructed
 * lazily only after the XREAL toggle is enabled.
 */
class MetaWearablesController(
    private val activity: MainActivity,
    private val dispatch: (String) -> Unit,
) {
    private val integrationPreferences = IntegrationPreferences(activity)
    private var xrealController: XrealWearablesController? = null

    private fun flags(): IntegrationFlags = integrationPreferences.snapshot()

    private fun xreal(): XrealWearablesController? {
        if (!flags().xrealEnabled) return null
        return xrealController ?: XrealWearablesController(activity) { flags().xrealEnabled }
            .also { xrealController = it }
    }

    private fun xrealPhoneFallback(): JSONObject = JSONObject()
        .put("provider", "xreal")
        .put("enabled", false)
        .put("target", "bundled")
        .put("installed", true)
        .put("tracking", "none")
        .put("displayMode", "screen_fixed_overlay")
        .put("glassesConnectionVerified", false)
        .put("runtimeAvailable", false)
        .put("fallback", "phone")

    fun status(): JSONObject {
        val current = flags()
        val xrealStatus = if (current.xrealEnabled) {
            xreal()?.status() ?: xrealPhoneFallback()
        } else {
            xrealPhoneFallback()
        }

        return JSONObject()
            .put("available", false)
            .put("registrationState", if (current.metaEnabled) "SAFE_DISABLED" else "DISABLED_BY_USER")
            .put("deviceCount", 0)
            .put("sessionState", "STOPPED")
            .put("cameraState", "STOPPED")
            .put("displayState", "STOPPED")
            .put("developerMode", BuildConfig.DEBUG)
            .put("reason", if (current.metaEnabled) "meta_dat_startup_guard" else "integration_disabled")
            .put("capabilities", JSONArray())
            .put("integrations", JSONObject()
                .put("meta", JSONObject()
                    .put("enabled", current.metaEnabled)
                    .put("runtimeAvailable", false)
                    .put("reason", if (current.metaEnabled) "meta_dat_startup_guard" else "integration_disabled"))
                .put("xreal", xrealStatus))
            .put("drivingFallback", IntegrationPolicy.drivingSurface(
                current,
                xrealStatus.optBoolean("runtimeAvailable", false),
            ).name.lowercase())
    }

    fun execute(action: String, requestId: String?, args: JSONObject): String {
        return when (action) {
            "meta_integration_status" -> ok(requestId, status())
            "meta_integration_set" -> setIntegration(requestId, args)
            "meta_phone_location" -> phoneLocation(requestId)
            "meta_xreal_status" -> ok(requestId, xreal()?.status() ?: xrealPhoneFallback())
            "meta_xreal_launch" -> {
                onUiThread(requestId) {
                    val controller = xreal()
                        ?: return@onUiThread error(requestId, "integration_disabled", "Enable XREAL Integration before opening the HUD.")
                    result(requestId, controller.launch(args.optString("mode", "assistant"), args))
                }
            }
            "meta_xreal_close" -> onUiThread(requestId) {
                val controller = xrealController ?: XrealWearablesController(activity) { flags().xrealEnabled }
                ok(requestId, controller.closeHud())
            }
            "meta_xreal_update" -> {
                onUiThread(requestId) {
                    val controller = xreal()
                        ?: return@onUiThread error(requestId, "integration_disabled", "XREAL Integration is turned off in ICARUS settings.")
                    result(requestId, controller.update(args))
                }
            }
            else -> executeMetaAction(action, requestId)
        }
    }

    private fun setIntegration(requestId: String?, args: JSONObject): String {
        return onUiThread(requestId) { setIntegrationOnUiThread(requestId, args) }
    }

    private fun setIntegrationOnUiThread(requestId: String?, args: JSONObject): String {
        val provider = args.optString("provider").trim().lowercase()
        val enabled = args.optBoolean("enabled", false)
        val updated = try {
            integrationPreferences.set(provider, enabled)
        } catch (_: IllegalArgumentException) {
            return error(requestId, "unsupported_integration")
        }
        if (provider == "xreal" && !enabled) {
            (xrealController ?: XrealWearablesController(activity) { false }).closeHud()
            if (BuildConfig.SPATIAL_TELEMETRY_ENABLED) {
                activity.stopService(android.content.Intent(activity, com.icarusalmighty.app.spatial.SpatialTelemetryService::class.java))
            }
            xrealController = null
        }
        return ok(requestId, JSONObject()
            .put("provider", provider)
            .put("enabled", enabled)
            .put("metaEnabled", updated.metaEnabled)
            .put("xrealEnabled", updated.xrealEnabled)
            .put("fallback", "phone"))
    }

    private fun onUiThread(requestId: String?, operation: () -> String): String {
        activity.runOnUiThread {
            val response = if (activity.isFinishing || activity.isDestroyed) {
                error(requestId, "activity_unavailable", "The ICARUS activity is closing.")
            } else try {
                operation()
            } catch (_: Exception) {
                error(requestId, "xreal_action_failed", "The HUD action could not be completed.")
            }
            dispatch(response)
        }
        return ""
    }

    private fun result(requestId: String?, data: JSONObject): String {
        val code = data.optString("error")
        return if (code.isNotBlank()) error(requestId, code) else ok(requestId, data)
    }

    @SuppressLint("MissingPermission")
    private fun phoneLocation(requestId: String?): String {
        val fineGranted = ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!fineGranted && !coarseGranted) {
            activity.runOnUiThread {
                activity.requestPermissions(
                    arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                    LOCATION_PERMISSION_REQUEST,
                )
            }
            return error(requestId, "location_permission_required", "Allow location while using ICARUS to enable the Driving Mode map and GPS.")
        }

        val manager = activity.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val locations = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            .mapNotNull { provider -> runCatching { manager.getLastKnownLocation(provider) }.getOrNull() }
        val location: Location = locations.maxByOrNull { it.time }
            ?: return error(requestId, "location_unavailable", "Waiting for a GPS fix. Keep Driving Mode open and try again.")

        val data = JSONObject()
            .put("latitude", location.latitude)
            .put("longitude", location.longitude)
            .put("accuracyMeters", location.accuracy.toDouble())
            .put("timestamp", location.time)
            .put("provider", location.provider)
        if (location.hasSpeed()) data.put("speedMph", location.speed * 2.2369362920544)
        if (location.hasBearing()) data.put("bearingDegrees", location.bearing.toDouble())
        if (location.hasAltitude()) data.put("altitudeMeters", location.altitude)
        return ok(requestId, data)
    }

    private fun executeMetaAction(action: String, requestId: String?): String {
        if (!flags().metaEnabled) {
            return error(requestId, "integration_disabled", "Meta Integration is turned off in ICARUS settings.")
        }
        return error(
            requestId,
            "meta_temporarily_guarded",
            "Meta Integration is enabled, but the DAT runtime remains crash-guarded in ICARUS 1.4.4 until device validation is complete.",
        )
    }

    private fun ok(requestId: String?, data: JSONObject): String = JSONObject()
        .put("ok", true)
        .put("requestId", requestId ?: JSONObject.NULL)
        .put("data", data)
        .toString()

    private fun error(requestId: String?, code: String, message: String? = null): String = JSONObject()
        .put("ok", false)
        .put("requestId", requestId ?: JSONObject.NULL)
        .put("error", code)
        .apply { if (!message.isNullOrBlank()) put("message", message) }
        .toString()

    fun close() {
        // Do not leave foreground telemetry owned by a destroyed host Activity.
        xrealController?.closeHud()
        xrealController = null
    }

    companion object {
        private const val LOCATION_PERMISSION_REQUEST = 4414
    }
}
