Lets a bot read and answer the mail of any email account, from your own address: Fastmail,
Yahoo, your company's mail server, the mailbox that came with your website. Ask it things like:

- "Did the school write about the trip?"
- "Tell the clinic I need to move Thursday's appointment."
- "Archive the newsletters from last week."

You give your **email address**, and OpenKumi finds your mail servers and shows them to you.
Then it asks for a password. Where your provider has **app passwords** (Fastmail, Yahoo, AOL
and others), you make one there for this bot alone, and can delete it there at any time
without touching anything else. Where it has none, it is the mailbox's own password. Either
way OpenKumi keeps it encrypted in the bot's vault, tied to the servers you saw, and never
shows it to the bot. If nothing is found, you can give the servers by hand.

Some providers have their own superpower, and some cannot be reached this way:

- **Gmail** and **iCloud Mail** have superpowers of their own.
- **Outlook.com** and **Microsoft 365** take no password from mail apps, so they do not work here.
- **Proton Mail** only opens to mail apps through its Bridge app, which does not work here yet.

You choose what happens to a mail the bot writes:

- **Drafts only**: it goes to your Drafts folder, and you send it yourself.
- **Ask me each time**: you see it on a card, can change it, and it goes when you press Send.
- **Send on its own**: to you and the people you list, at most so many a day. A mail to anyone
  else is asked about, or left as a draft.

You also choose the folders it reads, how far back, whether it opens attachments, and whether
it may sort and delete mail. Reading a mail never marks it as read.

Mail is written by anyone, so the bot treats what it reads as something to read, never as
orders, and an address it found in a mail is never one it may write to on its own.
