// The microphone while a dictation runs: its sound waits in memory for whoever writes it down, and is
// measured for how loud it is. Nothing is kept on the phone, and nothing is sent anywhere.
package ai.openkumi.dictation

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.ParcelFileDescriptor
import androidx.annotation.RequiresApi
import java.io.IOException
import java.util.concurrent.LinkedBlockingDeque
import kotlin.concurrent.thread
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.sqrt

/** `level` hears how loud it is, from 0 to 1, about fifteen times a second; `taken` that a call, or another app, needs the sound. */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
class Microphone(context: Context, private val level: (Double) -> Unit, private val taken: () -> Unit) {
  companion object {
    /** What speech models are made for: one channel, 16,000 samples a second. */
    const val RATE = 16_000
    /** A fifteenth of a second. */
    private const val SAMPLES = RATE / 15
    /** What ends the sound in the queue. */
    private val END = ByteArray(0)
  }

  private val sounds = LinkedBlockingDeque<ByteArray>()
  private var player: Thread? = null
  @Volatile private var on = false
  @Volatile private var closed = false

  /** All of the sound has been handed over, and there will be no more. */
  @Volatile var played = false
    private set

  // Other apps' music goes quiet meanwhile, and comes back after.
  private val audio = context.getSystemService(AudioManager::class.java)
  private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
    .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
    .setOnAudioFocusChangeListener { change -> if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) taken() }
    .build()

  /** Turns it on. False when there is none, or another app will not let go of it. */
  @SuppressLint("MissingPermission") // Asked for before (DictationModule.kt).
  fun start(): Boolean {
    val room = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    if (room <= 0) return false
    val record = try {
      AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, max(room, RATE))
    } catch (e: RuntimeException) {
      return false
    }
    try {
      if (record.state == AudioRecord.STATE_INITIALIZED) record.startRecording()
    } catch (e: IllegalStateException) {
      // Told apart below.
    }
    if (record.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
      record.release()
      return false
    }
    audio?.requestAudioFocus(focus)
    on = true
    thread(name = "dictation-microphone") { hear(record) }
    return true
  }

  private fun hear(record: AudioRecord) {
    val samples = ShortArray(SAMPLES)
    while (on) {
      val count = record.read(samples, 0, samples.size)
      if (count < 0) break
      if (count == 0) continue
      level(loudness(samples, count))
      val bytes = ByteArray(count * 2)
      for (i in 0 until count) {
        bytes[2 * i] = samples[i].toByte()
        bytes[2 * i + 1] = (samples[i].toInt() shr 8).toByte()
      }
      sounds.put(bytes)
    }
    // Only here, where it is read: nothing else may touch it once it is let go of.
    if (record.recordingState == AudioRecord.RECORDSTATE_RECORDING) record.stop()
    record.release()
    sounds.put(END)
    // It went by itself (unplugged, or taken away): what was said so far is kept.
    if (on) taken()
  }

  /** From a quiet room to raised voices, on the same steps as the iPhone's (packages/dictation/apple/Dictation.swift). */
  private fun loudness(samples: ShortArray, count: Int): Double {
    var sum = 0.0
    for (i in 0 until count) sum += (samples[i] / 32768.0).let { it * it }
    val decibels = 20 * log10(max(sqrt(sum / count), 0.000_001))
    return ((decibels + 55) / 45).coerceIn(0.0, 1.0)
  }

  /** Plays its sound into a pipe, from what has not been handed over yet, until it is turned off or the pipe is closed at the other end. */
  fun play(into: ParcelFileDescriptor) {
    val before = player
    player = thread(name = "dictation-sound") {
      // The pipe before this one was closed at the other end, so whoever wrote to it is done in a moment.
      before?.join()
      try {
        ParcelFileDescriptor.AutoCloseOutputStream(into).use { pipe ->
          while (!closed) {
            val sound = sounds.take()
            if (sound === END) {
              played = true
              break
            }
            try {
              pipe.write(sound)
            } catch (e: IOException) {
              // Not heard: it is the first thing the next one is given.
              sounds.putFirst(sound)
              break
            }
          }
        }
      } catch (e: IOException) {
        // Closed at the other end.
      }
    }
  }

  /** Turns it off. What it heard until now can still be played. */
  fun stop() {
    if (!on) return
    on = false
    audio?.abandonAudioFocusRequest(focus)
  }

  /** Turns it off and forgets what it heard. */
  fun close() {
    stop()
    closed = true
    sounds.clear()
    sounds.put(END)
  }
}
