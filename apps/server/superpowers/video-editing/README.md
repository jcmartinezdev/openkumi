Lets a bot edit the videos, sounds and pictures in its files with ffmpeg, the program most video
tools are built on. Ask it things like:

- "Cut the first 20 seconds off the clip I sent, and make a Short of it."
- "Join these three clips, put the music from files/music.mp3 under them, and make it as loud as
  YouTube plays it."
- "Burn the captions in captions.srt into the video."
- "Make a GIF of the part from 0:12 to 0:18."
- "Is anything silent or black in the video I sent?"

The bot looks at frames of what it made before it shows it to you, to catch text that runs off the
edge or a cut in the wrong place. It sees them with Claude Code and Codex; with other engines it
saves them in files/looks/ for you to look at. It can also tell how long a video is, how large and
how loud, and where it is silent, black or frozen.

The first time you activate it on a computer, OpenKumi downloads ffmpeg (about 60 MB) from
[ffmpeg.martin-riedl.de](https://ffmpeg.martin-riedl.de), checked against the checksums published
there. Every bot on the computer then uses that copy.

ffmpeg runs boxed in by the system, by macOS's sandbox or by bubblewrap on Linux: it can read only
the bot's own files, it writes only what it makes, and it has no network. So the bot can have it do
anything with its own files, and nothing else on your computer. On Linux, install bubblewrap first
(`sudo apt install bubblewrap` on Ubuntu and Debian). It is not available on Windows yet.

To bring in a clip or music from the web, the bot downloads it into its files first. With Remotion
it can make the animated parts of a video too, and with YouTube it can upload what it made.
