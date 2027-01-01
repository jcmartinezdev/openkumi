// A tap on a widget is a link the app is opened with, and it is to be done once, and never lost.
//
// React Native asks the app's screen for the link once its program runs. Two things are off with that.
// Android keeps the link with the screen and gives it back when it makes the screen anew (the app is
// opened from the recent ones, after its program was stopped), so what was tapped once would be done
// again. And a tap on a widget of an app whose program was stopped, which is most taps, comes as a
// second link, behind the one the screen had from before: React Native only passes that on once it runs.
package ai.openkumi.widgets

import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.core.app.OnNewIntentProvider
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/** The links widgets open the app with (`Scene.tap`). */
object Link {
  /** The screen has this one now, for the app to ask for as it starts. Other links are left as they are. */
  fun take(activity: Activity, intent: Intent?) {
    if (isOurs(intent)) activity.intent = intent
  }

  fun done(activity: Activity?) {
    if (isOurs(activity?.intent)) activity?.intent?.data = null
  }

  private fun isOurs(intent: Intent?) = intent?.data?.let { it.scheme == "openkumi" && it.host == "widget" } == true
}

class WidgetsPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> = listOf(object : ApplicationLifecycleListener {
    override fun onCreate(application: Application) = application.registerActivityLifecycleCallbacks(Screens)
  })

  // Once Expo has got ready, which it takes its time for (app updates), a second link comes here…
  override fun createReactActivityLifecycleListeners(activity: Context): List<ReactActivityLifecycleListener> = listOf(object : ReactActivityLifecycleListener {
    override fun onNewIntent(intent: Intent?): Boolean {
      (activity as? Activity)?.let { Link.take(it, intent) }
      return false
    }
  })

  private object Screens : Application.ActivityLifecycleCallbacks {
    // From Android 10 on. The app's own screen does not say that it was there before (MainActivity).
    override fun onActivityPreCreated(activity: Activity, state: Bundle?) {
      if (state != null) Link.done(activity)
    }

    override fun onActivityCreated(activity: Activity, state: Bundle?) {
      if (activity.intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) Link.done(activity)
      // …and before that, here.
      (activity as? OnNewIntentProvider)?.addOnNewIntentListener { Link.take(activity, it) }
    }

    override fun onActivityStarted(activity: Activity) {}
    override fun onActivityResumed(activity: Activity) {}
    override fun onActivityPaused(activity: Activity) {}
    override fun onActivityStopped(activity: Activity) {}
    override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) {}
    override fun onActivityDestroyed(activity: Activity) {}
  }
}
