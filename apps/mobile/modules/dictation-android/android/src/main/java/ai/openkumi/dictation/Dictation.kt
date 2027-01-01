// Dictation on Android: listens to the microphone and writes down what is said, with the speech
// recognition Android has on the phone itself (Android 13 or later, where the phone has one). Only
// ever that one: where there is none, there is no dictation, rather than one that sends the sound to
// a server. Which languages it knows is asked first, and the model of one is fetched when it is
// first used.
//
// Android's recognition is made for a short question: left to itself it stops at the first silence,
// and would open the microphone anew each time. So the microphone is this app's own (Microphone.kt),
// and its sound is handed over as one long recording that ends when the person is done. Should the
// phone's service end one of its own accord all the same, another is begun where it left off, with
// what was heard meanwhile. Everything here happens on the main thread, as the service asks for.
package ai.openkumi.dictation

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.speech.ModelDownloadListener
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.annotation.RequiresApi
import java.util.Locale

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
class Dictation(private val context: Context, private val send: (Map<String, Any>) -> Unit) {
  companion object {
    /** How long the last words may take once the microphone is off. */
    private const val LAST_WORDS = 5_000L
    /** How long a language's model may take to come, when the phone fetches it without saying how far it is. */
    private const val FETCHING = 90_000L
    /** So many goes in a row that heard nothing and ended at once are not silence: something is wrong. */
    private const val TRIES = 5

    /** Whether the phone can write down speech on its own. */
    fun canListen(context: Context) = SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
  }

  private val main = Handler(Looper.getMainLooper())
  private var recognizer: SpeechRecognizer? = null
  private var microphone: Microphone? = null
  private var language = ""
  private var settled = ""
  private var guess = ""
  /** Asked to stop: what was heard is still being written down. */
  private var stopping = false
  /** Finished, given up or failed: nothing more is listened to or said. */
  private var over = false

  /** The recording the service is hearing now. */
  private var hearing: Recording? = null

  private class Recording(val sound: ParcelFileDescriptor, val since: Long = SystemClock.elapsedRealtime()) {
    /** Something was made of it. */
    var heard = false
  }

  /** How many recordings in a row ended at once with nothing in them. */
  private var empty = 0

  /** Starts listening for `locale` (a tag like "en-US"), or else for the first of the phone's languages it knows. */
  fun start(locale: String?) {
    if (over) return
    try {
      recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
    } catch (e: UnsupportedOperationException) {
      return fail("unavailable", "This phone cannot write down speech on its own.")
    }
    choose(locale)
  }

  /** Stops listening. What is still being worked out is settled first, then `done` says all that was said. */
  fun stop() {
    if (over || stopping) return
    stopping = true
    val microphone = microphone ?: return finish()
    // The service hears the recording to its end, and says so; one that does not is not waited for for ever.
    microphone.stop()
    main.postDelayed({ if (!over) recognizer?.stopListening() }, LAST_WORDS / 2)
    main.postDelayed({ fail("failed", "The phone’s speech recognition did not answer.") }, LAST_WORDS)
  }

  /** Gives up: nothing more is said, not even what was heard last. */
  fun cancel() {
    if (over) return
    end()
    recognizer?.cancel()
    leave()
  }

  fun fail(code: String, message: String) {
    if (over) return
    end()
    leave()
    send(Said.failed(code, message))
  }

  private fun finish() {
    if (over) return
    end()
    leave()
    send(Said.done(joined(settled, guess)))
  }

  private fun end() {
    over = true
    main.removeCallbacksAndMessages(null)
    microphone?.close()
    hearing?.sound?.close()
    hearing = null
  }

  private fun leave() {
    recognizer?.destroy()
    recognizer = null
  }

  // ---- the language, and its model

  /** What is asked of the service, whichever recording it is for. */
  private fun intent(tag: String) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    putExtra(RecognizerIntent.EXTRA_LANGUAGE, tag)
    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
    putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_LATENCY)
  }

  private fun choose(wanted: String?) {
    val locales = context.resources.configuration.locales
    val asked = if (wanted != null) listOf(wanted) else (0 until locales.size()).map { locales[it].toLanguageTag() }
    support(intent(asked.first())) { support ->
      // A service that does not say what it knows is tried with the phone's first language.
      if (support == null) return@support listen(asked.first())
      val ready = support.installedOnDeviceLanguages
      val known = ready + support.pendingOnDeviceLanguages + support.supportedOnDeviceLanguages
      // The first of the phone's languages it knows, and of one it knows several ways the way that is there already.
      for (tag in asked) {
        val match = match(tag, ready) ?: match(tag, known) ?: continue
        return@support if (match in ready) listen(match) else fetch(match)
      }
      fail("language", if (wanted == null) "Dictation does not know any of your languages yet." else "Dictation does not know that language.")
    }
  }

  /** The same language among `tags`, as it is spoken in the same country if there is a choice. */
  private fun match(tag: String, tags: List<String>): String? {
    val locale = Locale.forLanguageTag(tag)
    val same = tags.filter { Locale.forLanguageTag(it).language == locale.language }
    return same.find { Locale.forLanguageTag(it).country == locale.country } ?: same.firstOrNull()
  }

  /** Asks the service which languages it knows; null when it does not say. */
  private fun support(intent: Intent, then: (RecognitionSupport?) -> Unit) {
    recognizer?.checkRecognitionSupport(intent, context.mainExecutor, object : RecognitionSupportCallback {
      override fun onSupportResult(support: RecognitionSupport) {
        if (!over) then(support)
      }

      override fun onError(error: Int) {
        if (!over) then(null)
      }
    })
  }

  /** Has the phone fetch a language's model, and listens once it is there. */
  private fun fetch(tag: String) {
    send(Said.preparing(0.0))
    val recognizer = recognizer ?: return
    // The phone may take the model in its own time, or not say how far it is: then it is looked at now and then.
    val started = SystemClock.elapsedRealtime()
    fun look() {
      support(intent(tag)) { support ->
        when {
          support != null && match(tag, support.installedOnDeviceLanguages) == tag -> listen(tag)
          SystemClock.elapsedRealtime() - started > FETCHING -> fail("later", "The phone is still fetching its speech model. Try again in a few minutes.")
          else -> main.postDelayed(::look, 2_000)
        }
      }
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      recognizer.triggerModelDownload(intent(tag))
      return look()
    }
    recognizer.triggerModelDownload(intent(tag), context.mainExecutor, object : ModelDownloadListener {
      override fun onProgress(completedPercent: Int) {
        if (!over) send(Said.preparing(completedPercent / 100.0))
      }

      override fun onSuccess() {
        if (!over) listen(tag)
      }

      override fun onScheduled() {
        if (!over) look()
      }

      override fun onError(error: Int) {
        if (over) return
        if (error == SpeechRecognizer.ERROR_CANNOT_LISTEN_TO_DOWNLOAD_EVENTS) look()
        else fail("later", "The phone could not fetch its speech model (error $error). Check its connection and try again.")
      }
    })
  }

  // ---- listening

  private fun listen(tag: String) {
    if (over) return
    // Stopped while getting ready, or the app was left: it does not begin to listen behind one's back.
    if (stopping || !inSight()) return finish()
    language = tag
    val microphone = Microphone(context, { level -> main.post { if (!over && !stopping) send(Said.level(level)) } }, { main.post { stop() } })
    this.microphone = microphone
    if (!microphone.start()) return fail("no-microphone", "There is no microphone to listen with.")
    send(Said.listening(tag))
    hear()
  }

  /** Whether the app is on the screen, also with a question of the phone's over it. */
  private fun inSight(): Boolean {
    val standing = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(standing)
    return standing.importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE
  }

  /** Hands the service a recording that goes on for as long as the microphone does. */
  private fun hear() {
    val microphone = microphone ?: return
    val (sound, into) = ParcelFileDescriptor.createPipe()
    val recording = Recording(sound)
    hearing = recording
    recognizer?.setRecognitionListener(Hearer(recording))
    recognizer?.startListening(intent(language).apply {
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, sound)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, Microphone.RATE)
      // Settled a piece at a time, until the recording ends and not before.
      putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
    })
    microphone.play(into)
  }

  /** A recording is over: the person is done, or another is begun for what they say next. */
  private fun heard(recording: Recording, error: Int? = null) {
    if (over || hearing !== recording) return
    recording.sound.close()
    hearing = null
    // What was only guessed at when it ended will not be settled any more.
    settle(guess)
    when (error) {
      SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> return fail("language", "Dictation does not know that language.")
      SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> return fail("denied", "OpenKumi is not allowed to use the microphone.")
    }
    if (stopping) {
      // Ending in silence is no failure. After any other, words may be missing, and that is not passed off as all that was said.
      val whole = error == null || error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
      if (!whole) return fail("failed", "The phone’s speech recognition stopped (error $error).")
      if (microphone?.played != false) return finish()
    }
    empty = if (recording.heard || SystemClock.elapsedRealtime() - recording.since > 2_000) 0 else empty + 1
    if (empty >= TRIES) return fail("failed", "The phone’s speech recognition stopped (error ${error ?: 0}).")
    // A service that is busy, or was just restarted, is given a moment.
    main.postDelayed({ if (!over) hear() }, if (error == null || empty == 0) 0 else 300L * empty)
  }

  private fun settle(words: String) {
    settled = joined(settled, words)
    guess = ""
  }

  /** Two pieces of what was said as one, with a space between them where there is none. */
  private fun joined(before: String, words: String): String {
    val more = words.trim()
    return if (before.isEmpty() || more.isEmpty()) before + more else "$before $more"
  }

  private inner class Hearer(private val recording: Recording) : RecognitionListener {
    private fun words(results: Bundle?) = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()

    /** Nothing that comes late, from a recording that is over, is let in. */
    private fun tell(change: () -> Unit) {
      if (over || hearing !== recording) return
      recording.heard = true
      change()
      send(Said.text(settled, if (settled.isEmpty() || guess.isEmpty()) guess else " $guess"))
    }

    override fun onPartialResults(results: Bundle?) {
      val words = words(results)
      if (words.isNotBlank()) tell { guess = words.trim() }
    }

    override fun onSegmentResults(results: Bundle) = tell { settle(words(results).ifBlank { guess }) }
    override fun onEndOfSegmentedSession() = heard(recording)

    override fun onResults(results: Bundle?) {
      tell { settle(words(results).ifBlank { guess }) }
      heard(recording)
    }

    override fun onError(error: Int) = heard(recording, error)

    override fun onReadyForSpeech(params: Bundle?) {}
    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rmsdB: Float) {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEndOfSpeech() {}
    override fun onEvent(eventType: Int, params: Bundle?) {}
  }
}
