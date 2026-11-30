package com.icarusalmighty.app

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.SystemClock
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import org.json.JSONObject

/** One explicitly requested cloud turn. Wake audio is never included. */
class CloudCommandCapture(private val context: Context) {
    @Volatile private var cancelled = false
    fun cancel() { cancelled = true }

    @SuppressLint("MissingPermission")
    fun transcribe(account: VoiceSessionState, generation: Long): String {
        fun active() = !cancelled && RuntimeMode.isCurrent(generation) &&
            RuntimeMode.current(context) == RuntimeMode.CLOUD && VoiceSessionStore.isCurrent(context, account)
        check(active())
        val rate = 16000
        val channel = AudioFormat.CHANNEL_IN_MONO
        val format = AudioFormat.ENCODING_PCM_16BIT
        val buffer = AudioRecord.getMinBufferSize(rate, channel, format)
        require(buffer > 0)
        val mic = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, rate, channel, format, maxOf(4096, buffer))
        val pcm = ByteArrayOutputStream()
        val frame = ShortArray(320)
        var lastSpeech = 0L
        try {
            mic.startRecording()
            val start = SystemClock.elapsedRealtime()
            while (active() && pcm.size() < 640000) {
                val count = mic.read(frame, 0, frame.size)
                check(count > 0)
                var peak = 0
                for (i in 0 until count) {
                    val sample = frame[i].toInt()
                    peak = maxOf(peak, abs(sample))
                    pcm.write(sample and 255)
                    pcm.write((sample shr 8) and 255)
                }
                val now = SystemClock.elapsedRealtime()
                if (peak > 650) lastSpeech = now
                if (lastSpeech > 0 && now - lastSpeech > 1000 || lastSpeech == 0L && now - start > 5000) break
            }
        } finally { mic.release() }
        check(active() && lastSpeech > 0)
        val header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        header.put("RIFF".toByteArray()).putInt(36 + pcm.size()).put("WAVEfmt ".toByteArray())
            .putInt(16).putShort(1).putShort(1).putInt(rate).putInt(rate * 2).putShort(2).putShort(16)
            .put("data".toByteArray()).putInt(pcm.size())
        val origin = requireNotNull(RuntimeMode.cloudOrigin())
        val conn = URL(origin + "/api/voice/transcribe").openConnection() as HttpURLConnection
        try {
            conn.instanceFollowRedirects = false
            conn.requestMethod = "POST"
            conn.connectTimeout = 5000
            conn.readTimeout = 22000
            conn.doOutput = true
            conn.setRequestProperty("Authorization", "Bearer " + account.token)
            conn.setRequestProperty("Content-Type", "audio/wav")
            conn.setFixedLengthStreamingMode(44 + pcm.size())
            check(active())
            conn.outputStream.use { it.write(header.array()); pcm.writeTo(it) }
            check(conn.responseCode == 200 && active())
            return JSONObject(conn.inputStream.bufferedReader().use { it.readText() }).getString("text")
        } finally { conn.disconnect() }
    }
}
