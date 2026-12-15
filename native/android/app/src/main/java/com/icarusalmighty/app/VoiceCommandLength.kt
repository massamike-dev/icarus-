package com.icarusalmighty.app

/** Match the cloud command limit without discarding trailing corrections. */
object VoiceCommandLength {
    // Kotlin String.length and JavaScript String.length both count UTF-16 units.
    private const val MAX_UNITS = 1000
    fun exceedsLimit(text: String): Boolean = text.length > MAX_UNITS
}
