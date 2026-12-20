package com.icarusalmighty.app

/** Google ID tokens are never delivered to local, legacy, or test origins. */
object GoogleCredentialPolicy {
    const val OFFICIAL_ORIGIN = "https://icarusassistant.com"
    fun enabled(privateTest: Boolean, runtimeMode: String, cloudOrigin: String?, pageUrl: String?): Boolean =
        !privateTest && runtimeMode == "cloud" &&
            cloudOrigin == OFFICIAL_ORIGIN && TrustedWebPolicy.isTrustedUrl(pageUrl, OFFICIAL_ORIGIN)

    fun validRequest(clientId: String, nonce: String): Boolean =
        clientId.length <= 255 && clientId.matches(Regex("[A-Za-z0-9_-]+\\.apps\\.googleusercontent\\.com")) &&
            nonce.matches(Regex("[A-Za-z0-9_-]{43}"))
}
