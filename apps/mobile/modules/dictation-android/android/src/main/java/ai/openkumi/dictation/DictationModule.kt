// Android's dictation, as an Expo module. It goes by the same name as the iPhone's and answers to the
// same calls (packages/dictation/apple/DictationModule.swift), so the app has one way of asking for
// either (packages/dictation/src/index.ts). What is said is written down on the phone (Dictation.kt).
//
// It is in a folder of its own, not beside the iPhone's: what is in that one decides whether the
// iPhone app needs a new build (docs/mobile-releases.md).
package ai.openkumi.dictation

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DictationModule : Module() {
  private val context: Context get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()
  /** The phone's speech service may only be used from the main thread, so everything here happens on it. */
  private val main = Handler(Looper.getMainLooper())

  /** The dictation under way, from when it is asked for: the phone may still be asking about the microphone. */
  private var current: Dictation? = null

  override fun definition() = ModuleDefinition {
    Name("OpenKumiDictation")
    Events("onDictation")

    Function("isAvailable") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && Dictation.canListen(context)
    }

    // Starts listening, ending any dictation that was under way. What it says comes as `onDictation` events.
    AsyncFunction("start") { locale: String? ->
      main.post { begin(locale) }
      Unit
    }

    AsyncFunction("stop") {
      main.post { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) current?.stop() }
      Unit
    }

    AsyncFunction("cancel") {
      main.post { giveUp() }
      Unit
    }

    OnDestroy {
      main.post { giveUp() }
    }
  }

  private fun giveUp() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) current?.cancel()
    current = null
  }

  private fun begin(locale: String?) {
    giveUp()
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || !Dictation.canListen(context)) {
      return sendEvent("onDictation", Said.failed("unavailable", "This phone cannot write down speech on its own."))
    }
    lateinit var dictation: Dictation
    // One that was given up says nothing more, whatever is still on its way from the speech service.
    dictation = Dictation(context) { said -> if (current === dictation) sendEvent("onDictation", said) }
    current = dictation
    allowed { yes ->
      if (current !== dictation) return@allowed
      if (yes) dictation.start(locale) else dictation.fail("denied", "OpenKumi is not allowed to use the microphone.")
    }
  }

  /** Asks for the microphone, unless it was given before, and says on the main thread whether it may be used. */
  private fun allowed(then: (Boolean) -> Unit) {
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) return then(true)
    val permissions = appContext.permissions ?: return then(false)
    permissions.askForPermissions({ main.post { then(permissions.hasGrantedPermissions(Manifest.permission.RECORD_AUDIO)) } }, Manifest.permission.RECORD_AUDIO)
  }
}
