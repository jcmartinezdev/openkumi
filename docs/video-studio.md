# Video Studio development plan

The first target is a 20-second product demo from a screen recording, a logo and a voice track.
A follow-up request should be able to shorten the opening, change a line and produce a vertical
cut while keeping the original wide export.

## What ships together

One activation gives a bot the local tools this computer can run. A quick cut uses ffmpeg alone.
For larger projects the bot can import footage, animate scenes with Remotion or HyperFrames, review a draft,
check the export and return the file. The [production guide](../apps/server/superpowers/video-studio/instructions.md)
routes the work. The [shot plan](../apps/server/superpowers/video-studio/starter/plan.md)
keeps the brief, evidence, edit decisions and export settings with the project.

The bot's Video Studio setting chooses the renderer when `video_new` creates a project.
An explicit `backend` applies to one new project. `video_import` and `video_render` recognize
the project's entry file so later changes to the setting cannot reinterpret the source.

`video_voiceover` measures spoken lines and produces a WAV and optional timed subtitles.
`video_captions` creates, shifts, converts or burns subtitles. `video_mix_audio` mixes original
sound, speech and music. The [sound guide](../apps/server/superpowers/video-studio/sound.md)
shows how to keep delayed narration and captions aligned.

## Recommended next steps

These are proposed additions to Video Studio. Each should work with the same project files.

1. **Transcription of existing recordings.** Add local transcription with an optional model
   downloaded on first use. Save editable word timings and export SRT or WebVTT. Keep corrections
   to names and numbers when a clip moves. Test by removing the first sentence from a demo and
   checking the remaining captions against the edited audio, including a pause and the last word.

2. **Reusable brand and scene files.** Build on the starter with a project palette, fonts, logo,
   caption styles and safe margins. Add a few editable scenes for a product close-up, a comparison,
   a chart and an end card. Test with a long translated heading and a wide screenshot in both
   orientations. The subject, captions and next step should stay visible without manual cropping.

3. **Voice revisions.** Save separate takes per line so a single revision only regenerates that
   line. Update shot lengths, captions and music fades after each change. Test that changing
   one line preserves the other takes and that music fades cleanly at the new ending.

4. **Review and repeatable exports.** Save the source revision, assets, props and edit settings
   used for each deliverable. Add a review sheet with timestamps around every cut, warnings for
   clipped text and a summary of audio peaks and unexpected silence. Test by reopening a project,
   reproducing a prior export and making a second cut without changing the first one.

Keep generation services and publishing optional. A user who only wants a local edit should
never have to connect an account, spend credits or download an unrelated model.
