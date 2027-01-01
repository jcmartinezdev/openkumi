// Reaching the computer, as the app does (packages/client/src/addresses.ts) and the iPhone's widgets do
// (modules/widgets/extension/Computer.swift): whatever answers at one of its addresses is asked who it
// is without being sent the key, and has to sign a value made up here with the key's hash, which only
// that computer and this phone know. Only then is it sent the key.
package ai.openkumi.widgets

import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.Response
import okio.BufferedSink
import org.json.JSONObject
import java.io.IOException
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.coroutines.resume

sealed class Trouble(val name: String) : Exception(name) {
  /** The app has not handed over a computer: it is not paired, or was not opened since it has widgets. */
  object Unpaired : Trouble("unpaired") { private fun readResolve(): Any = Unpaired }
  /** Nothing that is the computer answers. */
  object Unreachable : Trouble("unreachable") { private fun readResolve(): Any = Unreachable }
  /** The computer no longer lets this phone in. */
  object Refused : Trouble("refused") { private fun readResolve(): Any = Refused }
  /** The OpenKumi there is from before widgets. */
  object Older : Trouble("older") { private fun readResolve(): Any = Older }
  /** It answered, and said no: why, in its words. */
  class Said(val why: String) : Trouble("said")

  companion object {
    fun of(name: String, why: String?): Trouble = when (name) {
      "unpaired" -> Unpaired
      "refused" -> Refused
      "older" -> Older
      "said" -> Said(why ?: "")
      else -> Unreachable
    }
  }
}

class Computer(private val paired: Paired) {
  /** What a request to do something says. Never sent a second time when the line drops: it may have been done. */
  private object Once : RequestBody() {
    override fun contentType() = "application/json".toMediaType()
    override fun isOneShot() = true
    override fun writeTo(sink: BufferedSink) { sink.writeUtf8("{}") }
  }

  private enum class Answer { ITSELF, REFUSED, NO, LATE }
  private class Heard(val status: Int, val body: String)

  companion object {
    /** How long the addresses before one where the computer answered are waited for: HEAD_START in addresses.ts. */
    private const val HEAD_START = 700L
    private const val PATIENCE = 20_000L
    /** What answers is not known to be the computer yet, or is, and says no more than this. */
    private const val MOST = 4L * 1024 * 1024

    /**
     * Nothing is kept of what goes over it: no cookies, no copies. Sending on elsewhere is refused:
     * whatever is at an address has to answer for itself, or sent on to the real computer it would
     * come back with that one's proof.
     */
    private val line = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).build()
  }

  /** `still`: whether it is to be told, asked once it was found. If not, it is not, and says nothing. */
  suspend fun ask(method: String, path: String, still: () -> Boolean = { true }): String {
    val address = reach()
    if (!still()) return ""
    val request = Request.Builder().url(address + path).header("Authorization", "Bearer ${paired.key}")
      .method(method, if (method == "POST") Once else null).build()
    val heard = send(request, PATIENCE) ?: throw Trouble.Unreachable
    if (heard.status in 200..299) return heard.body
    if (heard.status == 401 || heard.status == 403) throw Trouble.Refused
    if (heard.status == 404 && method == "GET") throw Trouble.Older
    throw runCatching { JSONObject(heard.body).text("error") }.getOrNull()?.let(Trouble::Said) ?: Trouble.Unreachable
  }

  /** Asks every address at once, and gives the first, in their order, where the computer answered, as soon as the ones before it have answered too or had their head start. */
  private suspend fun reach(): String = coroutineScope {
    val urls = paired.addresses
    val answers = Channel<Pair<Int, Answer>>(Channel.UNLIMITED)
    val asking = launch {
      urls.forEachIndexed { i, address -> launch { answers.send(i to probe(address)) } }
      launch {
        delay(HEAD_START)
        answers.send(-1 to Answer.LATE)
      }
    }
    try {
      val heard = mutableMapOf<Int, Answer>()
      var late = false
      while (heard.size < urls.size) {
        val (i, answer) = answers.receive()
        if (i < 0) late = true else heard[i] = answer
        val first = urls.indices.firstOrNull { heard[it] == Answer.ITSELF } ?: continue
        if (late || (0 until first).all { it in heard }) return@coroutineScope urls[first].url
      }
      throw if (Answer.REFUSED in heard.values) Trouble.Refused else Trouble.Unreachable
    } finally {
      asking.cancel()
    }
  }

  private suspend fun probe(address: Address): Answer {
    val challenge = hex(ByteArray(16).also(SecureRandom()::nextBytes))
    val hash = hex(sha256(paired.key))
    val request = runCatching { Request.Builder().url("${address.url}/api/hello?challenge=$challenge&device=${hex(sha256("device:$hash"))}").build() }.getOrNull() ?: return Answer.NO
    val heard = send(request, (address.patience * 1000).toLong())?.takeIf { it.status == 200 } ?: return Answer.NO
    val said = runCatching { JSONObject(heard.body) }.getOrNull() ?: return Answer.NO
    if (said.text("app") != "openkumi" && said.text("app") != "open-bot") return Answer.NO
    val id = said.text("id") ?: return Answer.NO
    val device = said.optJSONObject("device") ?: return Answer.NO
    if (paired.serverId != null && paired.serverId != id) return Answer.NO
    if (!device.optBoolean("known")) return Answer.REFUSED
    // Says it knows this phone, but cannot sign with the key's hash: it is not the computer.
    val mac = Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(hash.toByteArray(), "HmacSHA256")) }
    val signed = hex(mac.doFinal("server:$id:$challenge".toByteArray()))
    return if (MessageDigest.isEqual(signed.toByteArray(), (device.text("proof") ?: "").toByteArray())) Answer.ITSELF else Answer.NO
  }

  /** Null when nothing answers in time, which looking up a name can take longer than: that is not waited for. */
  private suspend fun send(request: Request, patience: Long): Heard? = withTimeoutOrNull(patience) {
    suspendCancellableCoroutine { going ->
      val call = line.newCall(request)
      going.invokeOnCancellation { call.cancel() }
      call.enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) = going.resume(null)
        override fun onResponse(call: Call, response: Response) =
          going.resume(runCatching { response.use { Heard(it.code, it.peekBody(MOST).string()) } }.getOrNull())
      })
    }
  }
}

fun sha256(text: String): ByteArray = MessageDigest.getInstance("SHA-256").digest(text.toByteArray())
