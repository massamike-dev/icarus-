package com.icarusalmighty.app

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.UUID

object DepartureWarnings {
    fun schedule(context: Context, minutes: Int): String {
        require(minutes in 6..999)
        val alarms = context.getSystemService(AlarmManager::class.java)
        if (Build.VERSION.SDK_INT >= 31 && !alarms.canScheduleExactAlarms()) {
            return "Allow alarms and reminders for ICARUS in Android settings, then repeat your request."
        }
        val deadline = System.currentTimeMillis() + minutes * 60000L
        val id = UUID.randomUUID()
        val registered = mutableListOf<PendingIntent>()
        try {
            for (remaining in listOf(5, 2)) {
                val intent = Intent(context, DepartureWarningReceiver::class.java)
                    .setData(Uri.parse("icarus://departure/$id/$remaining"))
                    .putExtra("remaining", remaining)
                val delivery = PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE)
                registered.add(delivery)
                // Alarm-clock delivery keeps both user-requested alerts punctual during idle.
                alarms.setAlarmClock(AlarmManager.AlarmClockInfo(deadline - remaining * 60000L, null), delivery)
            }
        } catch (e: RuntimeException) {
            registered.forEach { alarms.cancel(it); it.cancel() }
            throw e
        }
        return "I'll give you a heads-up five minutes and two minutes before you leave."
    }
}

class DepartureWarningReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val remaining = intent.getIntExtra("remaining", 0)
        if (remaining != 5 && remaining != 2) return
        val result = goAsync()
        val main = Handler(Looper.getMainLooper())
        var engine: TextToSpeech? = null
        var done = false
        val finish = Runnable {
            if (!done) {
                done = true
                engine?.shutdown()
                result.finish()
            }
        }
        main.postDelayed(finish, 9000)
        runCatching {
            engine = TextToSpeech(context.applicationContext) { status -> main.post {
                if (!done) runCatching {
                    check(status == TextToSpeech.SUCCESS)
                    val tts = checkNotNull(engine)
                    VoicePreferences.apply(context, tts)
                    tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                        override fun onStart(id: String?) = Unit
                        override fun onDone(id: String?) { main.post(finish) }
                        @Deprecated("Platform callback")
                        override fun onError(id: String?) { main.post(finish) }
                    })
                    check(tts.speak("$remaining minutes until you need to leave.", TextToSpeech.QUEUE_ADD, null, "departure") == TextToSpeech.SUCCESS)
                }.onFailure { finish.run() }
            } }
        }.onFailure { finish.run() }
    }
}
