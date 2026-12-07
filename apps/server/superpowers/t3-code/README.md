Lets a bot hand coding work to the agents in [T3 Code](https://t3.codes/), and follow how it goes.
Ask it things like:

- "Ask T3 Code to fix the failing date test in the website project, and tell me when it's done."
- "What did the agents in T3 Code work on today?"
- "Find the thread where we talked about the release script, and tell me where it got to."

T3 Code has to run on the same computer as your bots, and be open whenever the bot uses it.

## Setting it up

There is no address to enter: the bot finds T3 Code on this computer by itself. The **MCP URL**
that T3 Code shows under *Use in another app (MCP)* is for apps like Claude or ChatGPT, not for
OpenKumi.

1. In T3 Code, open **Settings → Sharing & access**. Under **Authorized clients**, choose
   **Create link**, and copy the link's **pairing code**. Leave what the link may do as it is: a
   code that may only read cannot let the bot start threads.
2. Back here, choose **Activate superpower**. T3 Code's own page opens in the bot's browser.
3. Paste the pairing code there as the **sign-in code**, and choose what the bot may do.
4. Check that choice before you approve, since the page can pick a mode for you once the code is
   in. The code works once.

What the modes let the bot do:

- **Read only**: read projects and threads, and nothing else.
- **Supervised** and up: also start, message and stop threads. A thread the bot starts runs in no
  more than the mode you pick, so with Supervised its agent asks you in T3 Code before running
  commands or changing files.

The bot gets only T3 Code's tools for projects and threads: nothing that touches pull requests,
issues, settings or how a project is set up. It cannot answer an agent's questions or approvals
for you either.

The bot itself still cannot run code. The agents it starts in T3 Code can, as far as the mode you
picked lets them, so pick the lowest one that does the job. T3 Code lists the sign-in under
Settings → Sharing & access, where you can end it, and asks the bot to sign in again after 30
days.

The bot starts a thread only when you ask it to, and tells you which one it started. It can then
have OpenKumi follow the thread: no model runs while the agent works, and the bot is told when the
agent is done, or stops for an approval or a question. The thread shows in the bot's conversation
while it is followed, where you can stop following it.
