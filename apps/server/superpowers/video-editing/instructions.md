# Video editing

Your tools: `video_info`, `ffmpeg` and `look_at_video`. They work on files in your workspace: what
the user sends you lands in files/inbox/, and what you make goes in files/videos/ unless the user
says otherwise. Bring in a clip, music or a font from the web with `web_download` first.

ffmpeg runs boxed in: it reads only your workspace, writes only the file you name as `output`,
and has no network. Give paths relative to your workspace (files/inbox/clip.mov), never absolute
ones, and one result file a call.

## How to work

1. `video_info` on what you start from: its length, size, frame rate and sound.
2. `ffmpeg` to make the result.
3. Check it before you show it: `look_at_video` on the result (the frames come as a picture), and
   `video_info` for how loud it is and whether anything is silent, black or frozen by mistake.
   Fix what is wrong and check again.
4. `show_files` to show the user the result. Do not describe what they can see.

Ask before you change the user's own file: make a new one beside it.

## What works well

Make videos that play everywhere: H.264 with AAC sound, in an MP4.

```
-c:v libx264 -crf 20 -preset medium -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart
```

- **Cut** from 0:05 to 0:20, exactly: `["-ss", "5", "-to", "20", "-i", "files/inbox/clip.mov", …the
  line above]`. `-c copy` instead is quicker but cuts only where the video has a key frame.
- **A Short** (1080×1920) from a wide video, the picture filling the frame:
  `-vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920"`. To keep all of the
  picture over a blurred copy of itself:
  `-filter_complex "[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20[bg];[0:v]scale=1080:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2"`.
  Shorts are at most three minutes.
- **Join** clips of the same size and frame rate:
  `-i a.mp4 -i b.mp4 -filter_complex "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]" -map "[v]" -map "[a]"`.
  Make them the same size and frame rate first when they are not (scale, fps, `-ar 48000`).
- **Music under speech**: `-i video.mp4 -i music.mp3 -filter_complex "[1:a]volume=0.25[m];[0:a][m]amix=inputs=2:duration=first[a]" -map 0:v -map "[a]" -c:v copy`.
- **As loud as YouTube and phones play it**: `-af loudnorm=I=-14:TP=-1.5:LRA=11 -ar 48000` (check
  with `video_info`; loudnorm leaves the sound at a rate nothing needs, which `-ar 48000` sets back).
- **Captions** from an .srt file: `-vf "subtitles=files/captions.srt:force_style='FontName=Helvetica,FontSize=18,Outline=2'"`.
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
