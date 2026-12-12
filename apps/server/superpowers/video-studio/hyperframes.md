# HyperFrames projects

Open the project made with `video_new`. Read `plan.md` and `index.html`. The starter contains a
five-second animated title. Replace its text, design and timing with the user's story.

- Keep one root with `data-composition-id`, `data-start="0"`, `data-duration` in seconds and
  `data-width` and `data-height` in pixels. Use 1920 × 1080 for wide or 1080 × 1920 for vertical.
  Set the root size to the viewport. Keep text and focal points inside the safe area.
- Use HTML, CSS keyframes and inline SVG. Animate transform and opacity from a known first frame.
  Set explicit durations and delays. Avoid timers, network requests and random motion.
- Bring files in with `video_import`. Use the returned URL relative to `index.html`. Include
  fonts from `public/` with `@font-face`. No CDN scripts or external stylesheets.
- Use timed clips for footage. Give each a unique id and a track index. Set start and duration in
  seconds. Let the renderer seek the media. For example, a muted clip from the first second onward
  could use `<video id="take" class="clip" src="public/take.mp4" data-start="1" data-duration="3" data-track-index="1" muted playsinline></video>`.
- Call `video_render` with `{"project":"files/videos/demo","draft":true}`. Inspect the MP4 with
  `look_at_video` at the first reveal, cuts and ending. Fix the source and render again with
  `draft` omitted. HyperFrames exports a 30 fps MP4. Remotion compositions, props, frame ranges
  and codecs apply only to React projects.
- Mix narration and music after the picture edit. Keep subtitle files with the export.
