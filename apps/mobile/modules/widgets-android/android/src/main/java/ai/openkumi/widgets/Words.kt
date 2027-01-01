// The widgets' text, in the language the app is in, which can be another than the phone's
// (Settings › Appearance in the app). What the phone itself shows of them (their names in the list of
// widgets) is in the phone's.
package ai.openkumi.widgets

import android.content.Context
import android.content.res.Configuration
import android.text.format.DateFormat
import android.text.format.DateUtils
import androidx.annotation.StringRes
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Without a pairing, the phone's own. */
class Words(context: Context, paired: Paired?) {
  /** In the app's language. */
  val context: Context = if (paired == null) context else context.createConfigurationContext(Configuration(context.resources.configuration).apply { setLocale(Locale.forLanguageTag(paired.language)) })
  /** For numbers and times, which are then written as the app writes them. */
  val locale: Locale = if (paired == null) Locale.getDefault() else Locale.forLanguageTag(paired.locale)

  operator fun invoke(@StringRes text: Int, vararg values: Any): String = context.getString(text, *values)

  /** A time today, or a day and a time. */
  fun whenAt(at: Long): String = SimpleDateFormat(DateFormat.getBestDateTimePattern(locale, if (DateUtils.isToday(at)) "jmm" else "MMMdjmm"), locale).format(Date(at))

  /** How often an artifact is read again: `frequency` in packages/client/src/artifacts.ts. */
  fun frequency(minutes: Int): String = when {
    minutes <= 0 -> this(R.string.widget_manual)
    minutes == 60 -> this(R.string.widget_hourly)
    minutes == 1440 -> this(R.string.widget_daily)
    minutes == 10080 -> this(R.string.widget_weekly)
    minutes % 1440 == 0 -> this(R.string.widget_every_days, minutes / 1440)
    minutes % 60 == 0 -> this(R.string.widget_every_hours, minutes / 60)
    else -> this(R.string.widget_every_minutes, minutes)
  }

  fun trouble(trouble: Trouble): String = when (trouble) {
    Trouble.Unpaired -> this(R.string.widget_unpaired)
    Trouble.Unreachable -> this(R.string.widget_unreachable)
    Trouble.Refused -> this(R.string.widget_refused)
    Trouble.Older -> this(R.string.widget_older)
    is Trouble.Said -> trouble.why
  }
}
