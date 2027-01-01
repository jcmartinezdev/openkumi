// The app's side of its widgets: it hands them how to reach the computer and what the bots look like
// (Handed.kt), and says when there is something new to show. It answers to what the iPhone's does
// (modules/widgets/app/WidgetsModule.swift), which modules/widgets/index.ts describes for both.
package ai.openkumi.widgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.util.Base64
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.util.UUID

/** Where the bot's emoji goes on a picture: the centre and the font's size as shares of its side, and its tilt in degrees. */
class WidgetEmoji : Record {
  @Field val x: Float = 0f
  @Field val y: Float = 0f
  @Field val size: Float = 0f
  @Field val angle: Float = 0f
}

/** A picture the app drew, as PNG in base64, without the emoji: the app's drawing has none. */
class WidgetPicture : Record {
  @Field val png: String = ""
  @Field val emoji: WidgetEmoji? = null
}

class WidgetAddress : Record {
  @Field val url: String = ""
  @Field val patience: Double = 0.0
}

class WidgetServer : Record {
  @Field val key: String = ""
  @Field val serverId: String? = null
  @Field val addresses: List<WidgetAddress> = emptyList()
  @Field val language: String = "en"
  @Field val locale: String = "en-US"
}

class WidgetsModule : Module() {
  private val context: Context get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("OpenKumiWidgets")

    // For a button of the phone's own that calls the main assistant, as the iPhone has: with calls on Android.
    Events("onTap")
    Function("taken") { null as Double? }

    // The computer to reach. Gives back the pass its widgets' taps come with: the one there is, while the pairing is the same.
    AsyncFunction("pair") { server: WidgetServer ->
      val before = Handed.readPaired(context)
      val now = Paired(
        server.key, server.serverId, server.addresses.map { Address(it.url, it.patience) }, server.language, server.locale,
        pass = before?.takeIf { it.key == server.key }?.pass ?: UUID.randomUUID().toString(),
      )
      if (now != before) {
        // Another computer: what is kept of the one before goes.
        if (before?.key != now.key) {
          Work.stop(context)
          Handed.forgetAll(context)
        }
        Handed.write(context, now)
        reload()
      }
      now.pass
    }

    // The phone has left the computer: the widgets forget it, and say so.
    AsyncFunction("forget") {
      Work.stop(context)
      Handed.forgetAll(context)
      Widgets.show(context, Latest.kept(context))
    }

    // The bots there are pictures of, each with the label it was drawn with.
    AsyncFunction("drawn") { Handed.pictured(context) }

    // What a bot looks like. `label` says what it was drawn from, for the app to tell whether that
    // changed. All of it, for the widget that calls a bot, is not kept until there is one here.
    AsyncFunction("draw") { id: String, label: String, color: String, emoji: String, head: WidgetPicture, _: WidgetPicture ->
      Handed.write(context, Drawn(color, compose(head, emoji)), id, label)
    }

    // A bot that is gone.
    AsyncFunction("erase") { id: String -> Handed.forgetBot(context, id) }

    // The app has what was tapped, and is not to be given it again (WidgetsPackage.kt).
    Function("linkDone") { Link.done(appContext.currentActivity) }

    // There is something new to show: every widget asks the computer again.
    Function("reload") { reload() }
  }

  private fun reload() {
    if (Widgets.all.any { Widgets.placed(context, it).isNotEmpty() }) Work.now(context)
  }

  /** The app's picture with the emoji put on its sign, in as many pixels as the largest place it goes, on the sharpest phone. */
  private fun compose(picture: WidgetPicture, emoji: String): Bitmap? {
    val side = 176f
    val png = Base64.decode(picture.png, Base64.DEFAULT)
    val image = BitmapFactory.decodeByteArray(png, 0, png.size) ?: return null
    val drawn = Bitmap.createBitmap(side.toInt(), side.toInt(), Bitmap.Config.ARGB_8888)
    val canvas = Canvas(drawn)
    canvas.drawBitmap(image, null, RectF(0f, 0f, side, side), Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
    picture.emoji?.let {
      canvas.rotate(it.angle, it.x * side, it.y * side)
      canvas.emoji(emoji, it.x * side, it.y * side, it.size * side)
    }
    return drawn
  }
}
