// What the app hands its widgets: how to reach the computer it is paired with, and what each bot
// looks like. Widgets are drawn with the app closed, so it is kept on the phone: the computer's part
// enciphered with a key the phone's keystore never gives out, as the app keeps it too. None of it
// goes into a copy of the phone.
package ai.openkumi.widgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** An address of the computer, and how long it is given to answer, in seconds. */
data class Address(val url: String, val patience: Double)

/** The computer the phone is paired with, as the widgets need to know it. */
data class Paired(
  val key: String,
  /** The server's own id, once known: another one answering at one of the addresses is not it. */
  val serverId: String?,
  /** In the order they are tried. The app leaves out those the key may not be sent to. */
  val addresses: List<Address>,
  /** The language the app is in, and the one it writes numbers and times in ("en-US", "es-MX"). */
  val language: String,
  val locale: String,
  /**
   * Goes with a widget's tap that has the microphone listen, so the app can tell it from a link in a
   * web page. Made on this phone, for this pairing. No widget here has such a tap yet.
   */
  val pass: String,
) {
  fun toJson(): JSONObject = JSONObject()
    .put("key", key).put("serverId", serverId).put("language", language).put("locale", locale).put("pass", pass)
    .put("addresses", JSONArray(addresses.map { JSONObject().put("url", it.url).put("patience", it.patience) }))

  companion object {
    fun of(json: JSONObject) = Paired(
      json.getString("key"), json.text("serverId"),
      json.getJSONArray("addresses").objects().map { Address(it.getString("url"), it.getDouble("patience")) },
      json.getString("language"), json.getString("locale"), json.getString("pass"),
    )
  }
}

/** What a bot looks like: the colour of its body (#rrggbb), which its charts take, and its head, with its emoji on. */
class Drawn(val color: String, val head: Bitmap?)

object Handed {
  private const val ALIAS = "ai.openkumi.widgets"
  private const val CIPHER = "AES/GCM/NoPadding"
  private const val IV = 12

  private fun folder(context: Context) = File(context.noBackupFilesDir, "widgets")
  private fun paired(context: Context) = AtomicFile(File(folder(context), "paired"))
  private fun bots(context: Context) = File(folder(context), "bots")
  /** An id is the computer's word, so it is no file name as it is. */
  private fun bot(context: Context, id: String) = File(bots(context), hex(id.toByteArray()))

  // ---- the computer

  private fun secret(): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
    val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build()
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply { init(spec) }.generateKey()
  }

  /** Null when there is none, and when the phone can no longer read it: the app hands it over anew each time it starts. */
  @Synchronized
  fun readPaired(context: Context): Paired? = runCatching {
    val kept = paired(context).readFully()
    val cipher = Cipher.getInstance(CIPHER).apply { init(Cipher.DECRYPT_MODE, secret(), GCMParameterSpec(128, kept, 0, IV)) }
    Paired.of(JSONObject(String(cipher.doFinal(kept, IV, kept.size - IV))))
  }.getOrNull()

  @Synchronized
  fun write(context: Context, value: Paired) {
    val cipher = Cipher.getInstance(CIPHER).apply { init(Cipher.ENCRYPT_MODE, secret()) }
    val content = cipher.doFinal(value.toJson().toString().toByteArray())
    folder(context).mkdirs()
    paired(context).put(cipher.iv + content)
  }

  // ---- the bots

  /** The bots there are pictures of, each with the label it was drawn with. */
  @Synchronized
  fun pictured(context: Context): Map<String, String> = bots(context).listFiles().orEmpty().mapNotNull { folder ->
    runCatching { JSONObject(File(folder, "bot").readText()) }.getOrNull()?.let { it.getString("id") to it.getString("label") }
  }.toMap()

  @Synchronized
  fun readBot(context: Context, id: String): Drawn? = runCatching {
    val folder = bot(context, id)
    Drawn(JSONObject(File(folder, "bot").readText()).getString("color"), BitmapFactory.decodeFile(File(folder, "head.png").path))
  }.getOrNull()

  @Synchronized
  fun write(context: Context, value: Drawn, id: String, label: String) {
    val folder = bot(context, id).apply { mkdirs() }
    val png = ByteArrayOutputStream().also { value.head?.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    AtomicFile(File(folder, "head.png")).put(png)
    // Last: it says what the picture was drawn from.
    AtomicFile(File(folder, "bot")).put(JSONObject().put("id", id).put("label", label).put("color", value.color).toString().toByteArray())
  }

  @Synchronized
  fun forgetBot(context: Context, id: String) { bot(context, id).deleteRecursively() }

  /** The phone has left the computer: nothing of it stays. */
  @Synchronized
  fun forgetAll(context: Context) {
    folder(context).deleteRecursively()
    runCatching { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(ALIAS) }
  }

  // ---- what the computer said last, kept with them (Latest.kt)

  private fun latest(context: Context) = AtomicFile(File(folder(context), "latest.json"))

  @Synchronized
  fun readLatest(context: Context): JSONObject? = runCatching { JSONObject(String(latest(context).readFully())) }.getOrNull()

  /** Unless the phone has left the computer since, or is paired with another. Not kept, on a full phone, it is asked for again. */
  @Synchronized
  fun writeLatest(context: Context, of: Paired, value: JSONObject) {
    if (readPaired(context)?.pass == of.pass) runCatching { latest(context).put(value.toString().toByteArray()) }
  }

  // ---- the taps on Run now the computer was told of

  /**
   * Whether the computer may be told of this tap, which it is once: not if it was before, nor if the
   * phone has left it since. Kept on the phone, as Android has a tap's job done again when the app's
   * program ended halfway (Work.kt). Where that cannot be kept, on a full phone, it throws.
   */
  @Synchronized
  fun take(context: Context, tap: String, of: Paired): Boolean {
    if (readPaired(context)?.pass != of.pass) return false
    val taps = File(folder(context), "taps").apply { mkdirs() }
    if (!File(taps, tap).createNewFile()) return false
    // After a month no job of theirs is left to be done again.
    taps.listFiles().orEmpty().filter { System.currentTimeMillis() - it.lastModified() > 30 * 86_400_000L }.forEach { it.delete() }
    return true
  }
}

fun AtomicFile.put(content: ByteArray) {
  val out = startWrite()
  try {
    out.write(content)
    finishWrite(out)
  } catch (e: Throwable) {
    failWrite(out)
    throw e
  }
}

fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

// JSON's null is no text, which Android's reader says it is ("null").
fun JSONObject.text(name: String): String? = if (isNull(name)) null else optString(name)
fun JSONObject.number(name: String): Double? = if (isNull(name)) null else optDouble(name).takeIf { it.isFinite() }
fun JSONArray.objects(): List<JSONObject> = (0 until length()).mapNotNull(::optJSONObject)
