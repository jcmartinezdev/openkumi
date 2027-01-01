// Asking the computer with the app closed, which Android has done as jobs: it starts the app's program
// for a moment, lets it reach the network, and puts it off while the phone lies asleep.
package ai.openkumi.widgets

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.util.concurrent.ConcurrentHashMap

class Work : JobService() {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
  private val going = ConcurrentHashMap<Int, Job>()

  override fun onStartJob(job: JobParameters): Boolean {
    val app = applicationContext
    going[job.jobId] = scope.launch {
      var shown: Shown? = null
      try {
        job.extras.getString(RUN)?.let { start(app, it) }
        shown = Latest.shown(app).also { Widgets.show(app, it) }
      } finally {
        // Stopped halfway, Android knows, and a newer one may have its place.
        if (going.remove(job.jobId, coroutineContext[Job])) {
          jobFinished(job, false)
          next(app, shown)?.let { later(app, it) }
        }
      }
    }
    return true
  }

  /** Put off by Android, or asked for anew. An automation is not run a second time for that. */
  override fun onStopJob(job: JobParameters): Boolean {
    going.remove(job.jobId)?.cancel()
    return job.extras.getString(RUN) == null
  }

  override fun onDestroy() {
    scope.cancel()
    super.onDestroy()
  }

  private suspend fun start(context: Context, automation: String) {
    try {
      Latest.run(context, automation)
    } catch (trouble: Trouble) {
      Runs.refuse(automation, Words(context, Handed.readPaired(context)).trouble(trouble))
    } finally {
      Runs.starting.remove(automation)
    }
  }

  companion object {
    private const val NOW = 73_001
    private const val LATER = 73_002
    /** The first of 1,000 numbers, for a run each: one is not to take the place of another. */
    private const val RUNS = 74_000
    private const val RUN = "run"
    private const val MINUTE = 60_000L

    /** Every widget asks the computer again. */
    fun now(context: Context) = schedule(context, NOW, 0)
    fun later(context: Context, wait: Long) = schedule(context, LATER, wait)
    fun run(context: Context, automation: String) = schedule(context, RUNS + Math.floorMod(automation.hashCode(), 1000), 0, automation)

    fun stop(context: Context) {
      val scheduler = context.getSystemService(JobScheduler::class.java)
      scheduler.cancel(NOW)
      scheduler.cancel(LATER)
    }

    private fun schedule(context: Context, id: Int, wait: Long, run: String? = null) {
      val scheduler = context.getSystemService(JobScheduler::class.java)
      fun job() = JobInfo.Builder(id, ComponentName(context, Work::class.java)).setExtras(PersistableBundle().apply { putString(RUN, run) })
      // At once, for which Android has an allowance: past it, as soon as it will.
      if (wait <= 0 && Build.VERSION.SDK_INT >= 31 && scheduler.schedule(job().setExpedited(true).build()) == JobScheduler.RESULT_SUCCESS) return
      // By some time, or Android may wait for the phone to be charged and idle.
      scheduler.schedule(job().setMinimumLatency(wait).setOverrideDeadline(wait + if (wait > 0) 10 * MINUTE else 0).build())
    }

    /** In how long they are due again. None: there is none to draw, or no computer to ask, and the app says when there is. */
    private fun next(context: Context, shown: Shown?): Long? {
      val placed = Widgets.all.filter { Widgets.placed(context, it).isNotEmpty() }
      if (placed.isEmpty() || shown?.trouble == Trouble.Unpaired) return null
      val picked = placed.filterIsInstance<RunWidget>().firstOrNull()?.automations(context).orEmpty()
      val running = shown?.state?.automations.orEmpty().filter { it.id in picked && it.lastStatus == "running" }
      return listOfNotNull(
        // Looked at again soon, to say how it went: most take minutes, and a short one is over at once.
        running.maxOfOrNull { it.lastRunAt ?: 0 }?.let { if (System.currentTimeMillis() - it < 2 * MINUTE) MINUTE / 2 else 3 * MINUTE },
        Runs.next(),
        // Bots change far less than numbers do, and the app says when they have.
        if (shown == null || shown.trouble != null) 15 * MINUTE else if (placed.all { it is AskWidget }) 360 * MINUTE else 30 * MINUTE,
      ).min()
    }
  }
}
