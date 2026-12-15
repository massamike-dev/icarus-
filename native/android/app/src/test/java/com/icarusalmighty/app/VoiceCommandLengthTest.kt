package com.icarusalmighty.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VoiceCommandLengthTest {
    @Test fun acceptsTheExistingServiceBoundary() {
        assertFalse(VoiceCommandLength.exceedsLimit(""))
        assertFalse(VoiceCommandLength.exceedsLimit("x".repeat(999)))
        assertFalse(VoiceCommandLength.exceedsLimit("x".repeat(1000)))
        assertTrue(VoiceCommandLength.exceedsLimit("x".repeat(1001)))
    }

    @Test fun neverDiscardsTrailingCorrectionsOrTreatsLongInputAsConfirmation() {
        assertTrue(VoiceCommandLength.exceedsLimit("call Alex " + "x".repeat(990) + " actually cancel"))
        assertTrue(VoiceCommandLength.exceedsLimit("yes " + "x".repeat(1000)))
    }

    @Test fun countsUtf16UnitsLikeTheCloudService() {
        assertFalse(VoiceCommandLength.exceedsLimit("\uD83D\uDE00".repeat(500)))
        assertTrue(VoiceCommandLength.exceedsLimit("\uD83D\uDE00".repeat(500) + "x"))
    }
}
