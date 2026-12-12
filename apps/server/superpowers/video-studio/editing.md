# Footage, audio and finishing

Start with `video_info` on your source. Check whether each clip has audio before referring to
`[0:a]` or joining audio tracks. With `look_at_video`, sample the action and decide where to cut.
For accurate trims, re-encode at the cut. For a container change, try stream copy first.

`ffmpeg` reads only your workspace, writes the named output and has no network. Use relative
paths and a fresh output name. For instance, to prepare a five-second take for an existing
animation project, pass this object to `ffmpeg`. Each argument is one string.

```json
{
  "args": ["-ss", "2", "-i", "files/inbox/demo.mov", "-t", "5", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac"],
  "output": "files/videos/launch/public/take.mp4"
}
```

The shot is now available as `staticFile('take.mp4')`. For an unchanged source, use
`video_import` to avoid encoding it. Save standalone edits in `files/videos/`.

For narration, subtitle files, burn-in and music ducking, use the tools in
`superpowers/video-studio/sound.md`.

## What works well

For a widely playable MP4, use H.264 with AAC sound.

```
-c:v libx264 -crf 20 -preset medium -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart
```

- **Cut** from 0:05 to 0:20, exactly: `["-ss", "5", "-to", "20", "-i", "files/inbox/clip.mov", …the
  line above]`. `-c copy` instead is quicker but cuts only where the video has a key frame.
- **A Short** (1080×1920) from a wide video, the picture filling the frame:
  `-vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920"`. To keep all of the
  picture over a blurred copy of itself:
  `-filter_complex "[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20[bg];[0:v]scale=1080:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2"`.
  Check the crop on a few frames. Keep the important action in view.
- **Join** clips of the same size and frame rate:
  `-i a.mp4 -i b.mp4 -filter_complex "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]" -map "[v]" -map "[a]"`.
  Make them the same size and frame rate first when they are not (scale, fps, `-ar 48000`).
- **Music under speech**: `-i video.mp4 -i music.mp3 -filter_complex "[1:a]volume=0.25[m];[0:a][m]amix=inputs=2:duration=first[a]" -map 0:v -map "[a]" -c:v copy`.
- **A starting point for web audio**: `-af loudnorm=I=-14:TP=-1.5:LRA=11 -ar 48000` (check
  with `video_info`; loudnorm leaves the sound at a rate nothing needs, which `-ar 48000` sets back).
- **Text** on the picture: `drawtext=font=Helvetica:text='Hello':fontsize=64:fontcolor=white:x=(w-text_w)/2:y=h-200:box=1:boxcolor=black@0.5:boxborderw=20`.
  A font of your own: put it in your workspace and use `fontfile=files/fonts/name.ttf`.
- **A logo** in a corner: `-i video.mp4 -i logo.png -filter_complex "[1:v]scale=200:-1[l];[0:v][l]overlay=W-w-40:40"`.
- **Faster or slower**: `-filter_complex "[0:v]setpts=PTS/2[v];[0:a]atempo=2[a]"` (twice as fast).
- **A GIF**: `-vf "fps=12,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse"`.
- **The sound alone**: `-vn -c:a libmp3lame -q:a 2` into a .mp3.
- **A picture** from a video, for a thumbnail: `-ss 3 -i video.mp4 -frames:v 1 -q:v 2` into a .jpg.
- **Smaller** to send: a higher `-crf` (26 to 28), or `-vf scale=-2:720`.

Phones record with a rotation that ffmpeg applies by itself; trust what `video_info` says after.

If ffmpeg fails, read what it said: it names the option or filter it did not understand. A long
video takes minutes: wait for it rather than starting it again.
