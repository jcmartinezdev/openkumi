// Sharing a picture the app made, and keeping a copy of it in the phone's pictures. The picture is
// in the app's caches, and another app is let read that one file through a content:// address.
package ai.openkumi.share

import android.content.ClipData
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ShareModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("OpenKumiShare")

    // Before Android 10, adding a picture needs leave to write to all of the phone's storage, which is not asked for.
    Function("keeps") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q }

    AsyncFunction("share") { uri: String ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val picture = Uri.parse(uri)
      val send = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, picture)
        // The share sheet shows the picture from here, and passes on leave to read it.
        clipData = ClipData.newUri(activity.contentResolver, null, picture)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      activity.startActivity(Intent.createChooser(send, null))
    }

    AsyncFunction("keep") { uri: String, name: String ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw NotKept()
      val resolver = appContext.reactContext?.contentResolver ?: throw Exceptions.ReactContextLost()
      val kept = resolver.insert(
        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
        ContentValues().apply {
          put(MediaStore.MediaColumns.DISPLAY_NAME, name)
          put(MediaStore.MediaColumns.MIME_TYPE, "image/png")
          put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/OpenKumi")
          // Not shown by other apps until it is all there.
          put(MediaStore.MediaColumns.IS_PENDING, 1)
        },
      ) ?: throw NotKept()
      try {
        val from = resolver.openInputStream(Uri.parse(uri)) ?: throw NotKept()
        from.use { picture -> (resolver.openOutputStream(kept) ?: throw NotKept()).use { picture.copyTo(it) } }
        resolver.update(kept, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
      } catch (e: Exception) {
        resolver.delete(kept, null, null)
        throw e
      }
    }
  }
}

private class NotKept : CodedException("ERR_NOT_KEPT", "The phone did not take the picture.", null)
