# Script, voice, music and captions

Write for the ear. Open on the question or result, then explain one idea per shot. Read numbers
and acronyms as they should sound. Save the editable script alongside the plan. Prefer the
user's recording when supplied. For a synthetic voice, choose a voice matching the language.
Tell the user when narration is synthetic. Keep the script and voice choice with the project.

## Time the voice first

`video_voiceover` takes plain text and makes a local WAV. Each nonempty line is spoken as one
phrase. Request `captions` to get the start and end of each line measured from the audio.
Keep lines short enough to read. A gap of 0.2 seconds is added between lines by default.
The voices are lessac and ryan (US English), alan (UK English), thorsten (German), siwis
(French), davefx (Spanish) and faber (Brazilian Portuguese). Use the chosen model's terms.
Speed ranges from 0.6 to 1.6. Use a short sample to check unusual names before a long script.

```json
{
  "text": "Three meetings moved.\nYour afternoon is clear.",
  "voice": "lessac",
  "speed": 1,
  "pause": 0.25,
  "output": "files/videos/demo/voice.wav",
  "captions": "files/videos/demo/voice.srt"
}
```

Read the resulting timings before cutting the pictures. Leave room to finish the last line.

## Mix after the picture edit

Use `video_mix_audio` with a new output file. Gains are linear. Set `originalGain` to 0 for
a silent base or a scratch recording. Music loops as needed, fades at each end and lowers
during narration. Without a separate voice track, ducking follows the original audio.
Set `ducking` to false for a constant music level. For audio only choose WAV or M4A.

```json
{
  "video": "files/videos/demo/picture.mp4",
  "voiceover": "files/videos/demo/voice.wav",
  "music": "files/videos/demo/score.wav",
  "originalGain": 0,
  "musicGain": 0.18,
  "start": 0.5,
  "fade": 0.8,
  "output": "files/videos/demo/mix.mp4"
}
```

## Keep captions editable

`video_captions` takes either a `path` to plain SRT/WebVTT or `cues` such as
`[{"start":0.5,"end":2,"text":"Three meetings moved."}]`. Supply seconds in order without
overlap. For an existing recording, use verified text and timings. These tools do not
recognize speech. Never guess a transcript. Use a new SRT or WebVTT output to save editable
subtitles. SRT text is literal. WebVTT markup is stripped. Positioning is discarded.

When delaying a voice track, shift its captions by the same amount. Burn in captions only
when desired. For example, after the mix above, call `video_captions` with

```json
{
  "path": "files/videos/demo/voice.srt",
  "offset": 0.5,
  "video": "files/videos/demo/mix.mp4",
  "position": "bottom",
  "output": "files/videos/demo/captioned.mp4"
}
```

Check first and last cues, line breaks, contrast and safe margins with `look_at_video`.
Use `video_info` for loudness and peak checks. Offer a listening preview to the user.
