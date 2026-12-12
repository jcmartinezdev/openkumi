# Remotion animation and compositing

1. Open the Remotion project made with `video_new`. Use the existing source for revisions.
   Read `plan.md`, `src/Root.tsx` and `src/Scene.tsx`. Replace the sample artwork and text.
   Choose a layout and visual idea that fit this particular story.
2. Use `video_import` with `project` and `path` to copy a workspace file into `public/` without
   moving the original. It returns the actual name, including any suffix to avoid a collision.
   Download web assets directly there with `web_download`. Use `staticFile('logo.png')` in code.
3. The starter supports `image` or `clip` props with a file name relative to `public/`. For a
   first layout check after importing a clip, try this call to `remotion_still`.

```json
{
  "project": "files/videos/launch",
  "composition": "Short",
  "frames": [0, 30, 90, 149],
  "props": { "title": "Make room", "subtitle": "Move three meetings at once", "clip": "take.mp4" }
}
```

4. Match the shot length to the footage. For more scenes, use sequences with distinct actions
   and update the composition duration in frames. Keep reusable brand settings in the source.
   Save the chosen props as defaults or pass the same props to every preview and render.
5. Check up to four frames per call, especially around cuts and the longest text. Fix awkward
   crops, overlaps and empty frames. Use `video_render` with `draft: true` for a half-size
   check or `frames: [first, last]` for a difficult range. Omit both for the final export.
   For revisions set a fresh `output` path. Finish with the checks in the main instructions.

Remotion has separate license terms for larger teams. If the user needs to stay with ffmpeg,
keep to the editing guide. If a render fails, use the error to fix the project and try again.

## The project

```
plan.md         the brief, shots, sources and versions
src/index.ts    registerRoot(Root): leave it
src/Root.tsx    the compositions: id, size, fps, length in frames, defaultProps
src/Scene.tsx   what the video draws
public/         pictures, sounds, fonts and clips it uses
out/            what remotion_still and video_render make
```

A composition draws each frame from `useCurrentFrame()` alone, with nothing random and nothing
that waits for time to pass: the same frame always looks the same. `useVideoConfig()` gives
`fps`, `width`, `height` and `durationInFrames`. Write seconds as frames: `2 * fps`.

```tsx
import { AbsoluteFill, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'

const frame = useCurrentFrame()
const { fps } = useVideoConfig()
const opacity = interpolate(frame, [0, 15], [0, 1], { extrapolateRight: 'clamp' })
const pop = spring({ frame, fps, config: { damping: 200 } })   // 0 → 1, settles in about a second
<Sequence from={2 * fps} durationInFrames={3 * fps}>…</Sequence>  // a scene from 2 s to 5 s
<Img src={staticFile('logo.png')} />
```

- Inside a `<Sequence>`, `useCurrentFrame()` counts from the sequence's start.
- `@remotion/transitions` puts scenes one after another with fades and slides:
  `<TransitionSeries>`, `<TransitionSeries.Sequence durationInFrames={…}>`,
  `<TransitionSeries.Transition presentation={fade()} timing={linearTiming({ durationInFrames: 15 })} />`.
- Sound: `<Audio src={staticFile('music.mp3')} volume={0.4} />` from `remotion`, or
  `@remotion/media`'s `<Audio>` and `<Video>`. Clips: `<OffthreadVideo src={staticFile('clip.mp4')} />`.
- Fonts: put the .woff2 or .ttf in public/ and load it with `loadFont` from `@remotion/fonts`
  (`loadFont({ family: 'Brand', url: staticFile('brand.woff2') })`), then use `fontFamily: 'Brand'`.
  The computer's own fonts work too, by name.
- Text that has to fit a width: `fitText` from `@remotion/layout-utils`.
- Captions that appear word by word: `@remotion/captions`.
- Shapes and paths: `@remotion/shapes`, `@remotion/paths`; noise for organic motion: `@remotion/noise`;
  Lottie animations: `@remotion/lottie`; GIFs: `@remotion/gif`.
- Props: a composition's `defaultProps` can be changed per render with `props`, to make several
  versions of one video (a name, a title, a number).
- On a 1080×1920 Short, keep text out of the bottom fifth and the right edge, where the app's own
  buttons and captions sit.

Only these packages can be imported, besides your own files: remotion, react, react-dom and the
@remotion packages above (with @remotion/media-utils and @remotion/animation-utils). There is no
npm install. Plain CSS in `style={{…}}` works; there is no Tailwind.

Write TypeScript or JavaScript; the starter is TypeScript. Every file the project uses has to be in
its folder: the render cannot read the rest of your workspace.
