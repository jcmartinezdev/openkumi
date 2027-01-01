// What a widget shows is chosen here: Android opens it when one is added that needs it, and from the
// pencil or the wheel on one that is held. The lists come from the computer, and until it answers from
// what it said last.
package ai.openkumi.widgets

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.CheckBox
import android.widget.CompoundButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.Switch
import android.widget.TextView
import androidx.core.view.ViewCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

class SetupActivity : Activity() {
  private val scope = MainScope()
  private var id = AppWidgetManager.INVALID_APPWIDGET_ID
  private var widget: OurWidget? = null
  private var setup = Setup()
  private lateinit var words: Words
  /** Every button on the screen, with what says whether it is on. */
  private val buttons = mutableListOf<Pair<CompoundButton, () -> Boolean>>()

  /** In the app's language, as the widgets are. */
  override fun attachBaseContext(base: Context) = super.attachBaseContext(Words(base, Handed.readPaired(base)).context)

  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    // Left without choosing: a widget that was being added is not.
    setResult(RESULT_CANCELED)
    id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
    val provider = AppWidgetManager.getInstance(this)?.getAppWidgetInfo(id)?.provider?.className
    widget = Widgets.all.firstOrNull { it.javaClass.name == provider }
    if (widget == null || widget is LibraryWidget) return finish()
    words = Words(this, Handed.readPaired(this))
    setup = state?.getString(SETUP)?.let { Setup.of(JSONObject(it)) } ?: Setup.read(this, id)
    setContentView(R.layout.widget_setup)
    findViewById<TextView>(R.id.widget_title).setText(when (widget) {
      is ArtifactWidget -> R.string.widget_artifact
      is AskWidget -> R.string.widget_ask
      else -> R.string.widget_run
    })
    findViewById<View>(R.id.widget_done).setOnClickListener { done() }
    show(Latest.kept(this))
    scope.launch {
      val shown = withContext(Dispatchers.Default) { Latest.shown(applicationContext) }
      show(shown)
    }
  }

  override fun onSaveInstanceState(state: Bundle) {
    super.onSaveInstanceState(state)
    state.putString(SETUP, setup.toJson().toString())
  }

  override fun onDestroy() {
    scope.cancel()
    super.onDestroy()
  }

  private fun done() {
    val app = applicationContext
    // What was ticked when this was opened is picked too, now that its owner has seen it.
    val ticked = setup.artifact != null && buttons.any { (button, on) -> button is RadioButton && on() }
    Setup.write(app, id, setup.copy(picked = setup.picked || ticked))
    widget?.let { Widgets.show(app, Latest.kept(app), it, intArrayOf(id)) }
    Work.now(app)
    setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id))
    finish()
  }

  // ---- the lists

  private val sections: LinearLayout get() = findViewById(R.id.widget_rows)
  /** What is on the screen, so that it is not made anew under a finger for nothing. */
  private var listed: String? = null

  private fun show(shown: Shown) {
    val state = shown.state
    val scene = Scene(this, shown)
    val all = when (widget) {
      is ArtifactWidget -> state?.ranked?.map { Choice(it.id, it.title, state.bot(it.botId)?.name, state.bot(it.botId)) }
      is AskWidget -> state?.bots?.map { Choice(it.id, it.name, words(R.string.widget_main_assistant).takeIf { _ -> it === state.mainBot }, it) }
      else -> state?.automations?.map { Choice(it.id, it.title, state.bot(it.botId)?.name, state.bot(it.botId)) }
    }
    // One thing to choose, and nothing else: a tap on it is the choice.
    findViewById<View>(R.id.widget_done).visibility = if (widget is RunWidget || all.isNullOrEmpty()) View.GONE else View.VISIBLE
    val now = all?.joinToString("\n") { "${it.id} ${it.title} ${it.about}" } ?: shown.trouble?.name
    if (now == listed) return
    listed = now
    buttons.clear()
    sections.removeAllViews()
    if (all.isNullOrEmpty()) {
      if (state == null && shown.trouble == null) return
      return note(if (state == null) words.trouble(shown.trouble ?: Trouble.Unreachable) else words(if (widget is ArtifactWidget) R.string.widget_no_artifacts else R.string.widget_no_automations), Gravity.CENTER)
    }
    when (widget) {
      is ArtifactWidget -> {
        row(card(), scene, Choice("", words(R.string.widget_face), null, null), Switch(this), { setup.face }) { setup = setup.copy(face = !setup.face) }
        val card = card(R.string.widget_artifact)
        all.forEach { row(card, scene, it, RadioButton(this), { setup.artifact == it.id }) { setup = setup.copy(artifact = it.id) } }
      }
      is AskWidget -> {
        // By the ids they have now: one may have had another when it was chosen.
        fun named(id: String?) = id?.let { state?.bot(it)?.id }
        val main = state?.mainBot?.id
        val ask = card(R.string.widget_bot_to_ask)
        all.forEach { row(ask, scene, it, RadioButton(this), { (named(setup.ask) ?: main) == it.id }) { setup = setup.copy(ask = it.id.takeIf { id -> id != main }) } }
        val below = card(R.string.widget_bots_below)
        all.forEach {
          row(below, scene, it.copy(about = null), CheckBox(this), { setup.bots.any { id -> named(id) == it.id } }) {
            val bots = setup.bots.filter { id -> named(id) != null }
            val without = bots.filter { id -> named(id) != it.id }
            setup = setup.copy(bots = if (without.size < bots.size) without else (bots + it.id).take(4))
          }
        }
        note(words(R.string.widget_bots_below_about), Gravity.START)
      }
      else -> {
        val card = card()
        all.forEach { row(card, scene, it, RadioButton(this), { setup.automation == it.id }) { setup = setup.copy(automation = it.id); done() } }
      }
    }
    settle()
  }

  private data class Choice(val id: String, val title: String, val about: String?, val bot: Bot?)

  private fun settle() = buttons.forEach { (button, on) -> button.isChecked = on() }

  /** A card for rows, under a heading. */
  private fun card(heading: Int? = null): LinearLayout {
    if (heading != null) {
      val text = TextView(this, null, 0, R.style.WidgetText_Head)
      text.setText(heading)
      ViewCompat.setAccessibilityHeading(text, true)
      text.setPadding(px(16), px(20), px(16), px(8))
      sections.addView(text)
    }
    return LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundResource(R.drawable.widget_group_card)
      clipToOutline = true
      sections.addView(this, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    }
  }

  private fun row(card: LinearLayout, scene: Scene, choice: Choice, button: CompoundButton, on: () -> Boolean, tapped: () -> Unit) {
    val row = layoutInflater.inflate(R.layout.widget_setup_row, card, false) as LinearLayout
    row.findViewById<TextView>(R.id.widget_title).text = choice.title
    row.findViewById<TextView>(R.id.widget_label).run { text = choice.about; visibility = if (choice.about == null) View.GONE else View.VISIBLE }
    row.findViewById<ImageView>(R.id.widget_face).run { if (choice.bot == null) visibility = View.GONE else setImageBitmap(scene.head(choice.bot, 36f)) }
    // The whole row is the button: what is at its end only shows how it stands.
    button.isClickable = false
    button.isFocusable = false
    button.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    row.addView(button)
    buttons += button to on
    row.accessibilityDelegate = object : View.AccessibilityDelegate() {
      override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(host, info)
        info.className = button.accessibilityClassName
        info.isCheckable = true
        @Suppress("DEPRECATION")
        info.isChecked = button.isChecked
      }
    }
    row.setOnClickListener { tapped(); settle() }
    if (card.childCount > 0) card.addView(View(this).apply { setBackgroundColor(getColor(R.color.widget_rule)) }, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1).apply { marginStart = px(if (choice.bot == null) 16 else 64) })
    card.addView(row)
  }

  private fun note(text: String, place: Int) {
    val note = TextView(this, null, 0, R.style.WidgetText_Small)
    note.text = text
    note.maxLines = Int.MAX_VALUE
    note.gravity = place
    note.textAlignment = View.TEXT_ALIGNMENT_GRAVITY
    note.textSize = if (place == Gravity.CENTER) 15f else 13f
    note.setPadding(px(16), px(8), px(16), px(8))
    sections.addView(note, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, if (place == Gravity.CENTER) 0 else ViewGroup.LayoutParams.WRAP_CONTENT, if (place == Gravity.CENTER) 1f else 0f))
  }

  private fun px(dp: Int) = (dp * resources.displayMetrics.density).toInt()

  companion object {
    private const val SETUP = "setup"

    /** Opens it for a widget that is there. */
    fun tap(context: Context, id: Int): PendingIntent = PendingIntent.getActivity(
      context, id,
      Intent(context, SetupActivity::class.java).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }
}
