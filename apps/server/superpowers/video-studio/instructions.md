# Video Studio

Use one project for the whole job. Choose the simplest path that delivers the request. Use only
the tools listed for you. If an engine is unavailable, explain what that rules out and use the
other for what it can do.

- **A direct edit** such as a trim, crop, audio change or GIF needs no storyboard. Read
  `superpowers/video-studio/editing.md`, inspect the input, edit a copy and check the result.
- **An original video or a substantial recut** starts with a brief and a timed shot list.
  Read `superpowers/video-studio/direction.md`. For footage and finishing, use the editing guide.
- **Speech, music and captions** use `superpowers/video-studio/sound.md`. Write the script
  in spoken phrases, synthesize or import narration and time the scenes to its actual length.
- **A revision** starts in the existing project. Read its plan and source, preserve everything
  the user liked and export a new version. Never overwrite the user's originals.

## Choose a renderer

For a new animation call `video_new` with a fresh folder. Omit `backend` to use the bot's
saved choice. If the user names HyperFrames or Remotion for this video, pass `"hyperframes"`
or `"remotion"` for that call only. Never change the setting for a one-off request.
If the requested renderer is unavailable, explain that before proposing another.

Use the actual project files for every later step. Read `superpowers/video-studio/hyperframes.md`
for `index.html` or `superpowers/video-studio/animation.md` for Remotion's `src/index.ts`.
A setting change leaves existing projects alone. To remake one in a different renderer, create
a sibling project, reuse the assets and shot timings and rebuild the scenes there.

## Get the material ready

Use the conversation and the files first. Ask only about missing choices that change the result.
If the user asked for a plan or storyboard, deliver that stage before producing the video.

1. Find uploads in `files/inbox/`. Use `video_info` with `checks: false` for fast metadata and
   `look_at_video` for a sheet of frames. Look closer at possible cuts with `from` and `to` in
   seconds. Find the strongest moment before deciding what opens the video.
2. Keep the work in `files/videos/<name>/`. For animation, call `video_new` **before** writing
   anything there. It creates an editable project with a `plan.md`. For a multi-shot edit without
   animation, use `superpowers/video-studio/starter/plan.md` as a template. Fill in the useful
   parts and keep it current as you work.
3. Use material the user supplied or has permission to use. Download remote assets with
   `web_download` and record their sources and any required credit. Renders have no internet.
   Use `video_import` to copy local assets into a project. Use the exact returned names.
4. For synthetic narration use `video_voiceover` locally. For external generation, use a connected
   service such as Runway or Higgsfield only when requested, following its own instructions for
   uploads, costs and approval. Without one, design with the material available. Don't invent
   a recording, transcript, product screen or testimonial.

## Make the cut

For mixed work, prepare just the useful takes with `ffmpeg` and place them in the project's
`public/` folder. Build the motion and cuts to their actual lengths. Preview key frames with
`remotion_still` for Remotion. For either engine use `video_render` with `draft: true`, then
`look_at_video`. Fix timing and layout before the
full render. Use the editable source for changes. Avoid encoding a finished video repeatedly.

## Check the file you will deliver

- Check the **final export** with `video_info` for duration, frame size, frame rate, sound,
  loudness, silence, black or frozen stretches. It skips whole-file checks over 20 minutes.
  A deliberate hold or pause may be right. Investigate surprises and check again after a fix.
- Use `look_at_video` across the export and near transitions. Check legibility at phone size,
  crops, captions, flashes, the first impression and the last readable hold. Inspect exact first
  and last frames in the composition too. A draft can differ from the final file.
- You cannot hear the mix. If frames aren't visible to you, offer the saved contact sheet with
  `show_files`. Be precise about what you could actually check.
- Deliver the requested files with `show_files`, excluding drafts and work files unless requested.
  Say where the editable project is. Record the version, settings and remaining review needs in
  the plan. Publishing is a separate action through the relevant connection when requested.
