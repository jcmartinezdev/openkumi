Lets a bot make videos with [Remotion](https://www.remotion.dev), where a video is written as code:
React components that draw each frame. It suits animated titles, explainers, product promos,
numbers that move, captions and Shorts. Ask it things like:

- "Make a 15-second Short announcing our new feature, with our logo and colours."
- "Turn the numbers in sales.csv into a 30-second animated chart."
- "Make a five-second intro for my YouTube videos."

The bot starts a project in its files, writes the video, looks at frames of it, renders a quick
draft and then the video itself, as MP4, WebM, MOV or GIF. It sees the frames with Claude Code and
Codex; with other engines it saves them for you to look at. With the YouTube superpower it can
upload what it made, with Video editing it can cut it together with your own clips, and with
Runway or Higgsfield it can add clips they make.

The first time you activate it on a computer, OpenKumi downloads Remotion from npm and the browser
it renders in from Remotion's own site, each checked against the version OpenKumi names: about
650 MB together. Every bot on the computer then uses that copy.

Rendering runs boxed in by the system, by macOS's sandbox or by bubblewrap on Linux: it reads only
the video's project and Remotion, writes only the video, and reaches no network, only the two ports
of your computer where Remotion's browser and its page talk. So whatever a video uses, pictures, music and
fonts, has to be in the project's public/ folder; the bot downloads it there first. On Linux,
install bubblewrap first (`sudo apt install bubblewrap` on Ubuntu and Debian). It is not available
on Windows yet.

**Remotion's license.** Remotion is not open source. It is free for individuals, and for companies
and teams of up to three people. A larger company needs one of Remotion's company licenses to make
videos with it: see [remotion.dev/license](https://www.remotion.dev/docs/license). OpenKumi does
not ship Remotion; your computer downloads it from its makers.
