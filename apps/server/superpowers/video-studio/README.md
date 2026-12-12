Give the bot a clip to edit, a folder of screenshots or just an idea. Video Studio lets it plan
the story, cut footage, animate scenes and mix sound in the same project.

Choose **Remotion** (the default, with React) or **HyperFrames** (HTML and CSS) under
**Video renderer** in this bot’s Video Studio settings. You can also name either one in
a request. That choice applies to the new project only. Revisions use its original renderer.

**Things to try**

- “Turn these three screen recordings into a 20-second launch video. Show the result first.”
- “Use HyperFrames for this one. Narrate the script and send me a captioned MP4 and an SRT.”
- “Keep my voice recording and lower the background music whenever I speak.”
- “Make a vertical version with bigger titles. Keep the wide one too.”
- “Animate the figures in sales.csv and hold the final chart long enough to read.”
- “Trim the first five seconds, add the subtitles I sent and make a GIF of the last shot.”

For a bigger project the bot keeps a shot list, the files it used and the editable scenes in
its workspace. You can ask for a different cut later. It can deliver MP4, MOV, WebM or GIF files.

**Speech and captions.** The bot can narrate a script locally in US or British English,
German, French, Spanish or Brazilian Portuguese. It can time subtitles to this narration,
retime an SRT or WebVTT file, or burn captions into a copy. For an existing recording,
supply a timed transcript. Video Studio does not transcribe recordings.

**Before delivery** the bot can check the length, size and loudness, find black, frozen or
silent stretches and sample frames. Claude Code and Codex can see those frames. Other engines
save previews for you to check. The bot can measure sound, but it cannot listen to the mix.

**Setup** takes one activation per bot with no account. OpenKumi downloads each program when
first needed, checks the download and shares that copy across bots on this computer.

- Editing and checking use [ffmpeg](https://ffmpeg.org/) and ffprobe, about 60 MB from
  [ffmpeg.martin-riedl.de](https://ffmpeg.martin-riedl.de).
- Animation downloads [Remotion](https://www.remotion.dev/) or
  [HyperFrames](https://hyperframes.heygen.com/) from npm. They share a local Chrome
  Headless Shell. A simple trim skips these downloads. If you had the old Remotion
  superpower, the first render downloads the new packages and browser separately.
- Narration downloads [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) and just the
  chosen [Piper voice](https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/vits.html).
  Check the voice's model card for its terms. The script stays on your computer during synthesis.

The programs run on Mac and Linux. On Linux they need bubblewrap (`sudo apt install bubblewrap`
on Ubuntu and Debian). Both animation engines also need glibc 2.35 or later. You can still edit with ffmpeg
where only it works. Windows is unsupported.

The system boxes each run in. ffmpeg reads the bot’s workspace and a render reads just its
project. Speech synthesis reads the script and voice files. These programs write only into
temporary folders and have no internet access. A render uses local ports for its browser. The bot can download assets into its files beforehand.

**Remotion’s license** applies to videos made with Remotion. It is free for individuals and
teams of up to three people. Larger companies need a
[Remotion company license](https://www.remotion.dev/docs/license).

If you also connect Runway or Higgsfield, the bot can use clips you generate there. YouTube
uploads use the separate YouTube connection. None of these accounts is needed to make a video.
