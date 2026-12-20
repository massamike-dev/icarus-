package com.icarusalmighty.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GoogleCredentialPolicyTest {
    @Test fun onlyOfficialProductionCloudCanReceiveGoogleCredentials() {
        val origin = GoogleCredentialPolicy.OFFICIAL_ORIGIN
        assertTrue(GoogleCredentialPolicy.enabled(false, "cloud", origin, "$origin/register"))
        assertFalse(GoogleCredentialPolicy.enabled(true, "cloud", origin, origin))
        assertFalse(GoogleCredentialPolicy.enabled(false, "local", origin, origin))
        assertFalse(GoogleCredentialPolicy.enabled(false, "cloud", "https://icarusassistant.base44.app", origin))
        for (url in listOf("https://icarusassistant.com.evil.test", "http://icarusassistant.com", "$origin:8443", "https://evil@icarusassistant.com", RuntimeMode.LOCAL_URL)) {
            assertFalse(GoogleCredentialPolicy.enabled(false, "cloud", origin, url))
        }
    }

    @Test fun requestNeedsGoogleClientIdAndServerNonce() {
        assertTrue(GoogleCredentialPolicy.validRequest("test-123.apps.googleusercontent.com", "a".repeat(43)))
        assertFalse(GoogleCredentialPolicy.validRequest("test-123.apps.googleusercontent.com.evil.test", "a".repeat(43)))
        assertFalse(GoogleCredentialPolicy.validRequest("test-123.apps.googleusercontent.com", "a".repeat(42)))
        assertFalse(GoogleCredentialPolicy.validRequest("test-123.apps.googleusercontent.com", "a".repeat(42) + "+"))
    }
}
