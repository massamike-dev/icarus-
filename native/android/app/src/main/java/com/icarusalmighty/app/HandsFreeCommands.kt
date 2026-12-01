package com.icarusalmighty.app

/** Offline commands stay available even when the hosted interface cannot load. */
object HandsFreeCommands {
    data class Command(val action: String, val value: String = "")
    val supported = setOf("get_battery", "toggle_flashlight", "set_volume", "make_call", "navigate_to", "open_app", "set_timer", "stop_listening", "cancel", "go_home", "close_app")
    fun parse(text: String): Command? {
        val normalized = text.trim().removeSuffix(".").replace(Regex("(?i)^yes(?:,\\s*|\\s+)"), "").trim()
        val t = normalized.lowercase()
        Regex("""(?:little light[, ]+)?(?:i need to leave|i have to leave|remind me to leave) in (ten|[0-9]{1,3}) minutes?""").matchEntire(t)?.let {
            val minutes = if (it.groupValues[1] == "ten") 10 else it.groupValues[1].toInt()
            if (minutes in 6..999) return Command("departure", minutes.toString())
        }
        if (t in setOf("stop", "cancel", "never mind", "nevermind")) return Command("cancel")
        if (t in setOf("stop listening", "disable listening", "go to sleep")) return Command("stop_listening")
        if (t in setOf("go home", "home", "go to home", "go to the home screen", "return home", "back to home", "close", "close app", "close this app", "close the app")) return Command("go_home")
        // Android Home backgrounds the foreground app; this never force-stops a package.
        if (t.startsWith("close ") && t.length > 6) return Command("close_app", normalized.drop(6).trim())
        if (t == "force stop" || t == "force-stop" || t.startsWith("force stop ") || t.startsWith("force-stop ")) return Command("unsupported_force_stop")
        val timeQuestion = t.trimEnd('?').replace('’', '\'')
        if (timeQuestion in setOf("what time is it", "what's the time", "what is the time", "tell me the time")) {
            return Command("get_time")
        }
        if (t in setOf("battery", "battery level", "what's my battery", "what is my battery level")) return Command("get_battery")
        Regex("(?:turn (on|off) (?:the )?(?:flashlight|torch)|(?:flashlight|torch) (on|off))").matchEntire(t)?.let {
            return Command("toggle_flashlight", it.groupValues[1].ifBlank { it.groupValues[2] })
        }
        Regex("(?:set )?volume (?:to )?(\\d{1,3})(?: percent|%)?").matchEntire(t)?.let {
            return it.groupValues[1].toInt().takeIf { n -> n in 0..100 }?.let { n -> Command("set_volume", "$n") }
        }
        Regex("(?:set (?:a )?)?timer (?:for )?(\\d+) (seconds?|minutes?)").matchEntire(t)?.let {
            val amount = it.groupValues[1].toLongOrNull()?.takeIf { n -> n in 1..86400 } ?: return null
            val seconds = amount * (if (it.groupValues[2].startsWith("minute")) 60 else 1)
            return seconds.takeIf { n -> n in 1..86400 }?.let { n -> Command("set_timer", "$n") }
        }
        Regex("""(?:please\s+)?(?:open|show|launch|bring up)\s+(?:the\s+)?(?:phone\s+)?dialer(?:\s+(?:for|with)\s+(.+))?""", RegexOption.IGNORE_CASE)
            .matchEntire(normalized.trimEnd('.', '!', '?'))?.let {
                return Command("open_dialer", it.groupValues[1].trim())
            }
        for ((prefix, action) in listOf("call " to "make_call", "navigate to " to "navigate_to", "open " to "open_app")) {
            if (t.startsWith(prefix) && t.length > prefix.length) return Command(action, normalized.drop(prefix.length).trim())
        }
        return null
    }
    fun confirms(text: String) = text.trim().lowercase().removeSuffix(".") in setOf("yes", "confirm", "yes confirm", "do it")
}
