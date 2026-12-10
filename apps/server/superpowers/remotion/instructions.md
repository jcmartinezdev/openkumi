# Remotion

Your tools: `remotion_new`, `remotion_still` and `remotion_render`. A video is a Remotion project
in your workspace, a folder of React components that draw each frame, which you write with your
file tools. Keep projects in files/videos/<name>/.

## How to work

1. Agree what the video is: how long, what size, what it says and shows. Shorts, Reels and
   TikTok are 1080×1920; YouTube is 1920×1080; 30 fps unless asked otherwise.
2. `remotion_new` with a new folder. Read its src/Root.tsx and src/Scene.tsx, then change them.
3. Put everything the video uses in the project's public/ folder: pictures, music, fonts, clips.
   The render has no network, so download them there first with `web_download`, or copy them from
   the user's files. Use them with `staticFile('name.png')`.
4. `remotion_still` on a few frames (the start, each scene, the end): you see them. Fix text that
   runs off the edge, things that overlap, a blank or wrong scene, and look again.
5. `remotion_render` with `draft: true`, and look at the frames it shows you. Then render it in
   full, and `show_files` the video to the user. With the Video editing superpower, `video_info`
   tells you how loud it is.

A render that fails says why: read it, fix the code, render again.

## The project

```
src/index.ts    registerRoot(Root): leave it
src/Root.tsx    the compositions: id, size, fps, length in frames, defaultProps
src/Scene.tsx   what the video draws
public/         pictures, sounds, fonts and clips it uses
out/            what remotion_still and remotion_render make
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
