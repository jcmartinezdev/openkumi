package ai.openkumi.dictation

/** What a dictation says while it runs, as the app is told it: packages/shared/src/dictation.ts has what each is. */
object Said {
  fun preparing(progress: Double) = mapOf("type" to "preparing", "progress" to progress)
  fun listening(locale: String) = mapOf("type" to "listening", "locale" to locale)
  fun level(level: Double) = mapOf("type" to "level", "level" to level)
  fun text(settled: String, guess: String) = mapOf("type" to "text", "settled" to settled, "guess" to guess)
  fun done(text: String) = mapOf("type" to "done", "text" to text)
  fun failed(code: String, message: String) = mapOf("type" to "failed", "code" to code, "message" to message)
}
