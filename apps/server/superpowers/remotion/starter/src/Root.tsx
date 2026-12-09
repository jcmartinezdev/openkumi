// The project's compositions: each is a video Remotion can render, with its id, size, frame rate,
// length in frames and the props it starts with. Both of these show the same scene, sized for a
// Short and for YouTube; add or change compositions for the video you are making.
import React from 'react'
import { Composition } from 'remotion'
import { Scene, type SceneProps } from './Scene'

const FPS = 30
const defaultProps: SceneProps = {
  title: 'Hello!',
  subtitle: 'Made with Remotion',
  background: '#1f5fe0',
  accent: '#ffd84a',
}

export const Root: React.FC = () => (
  <>
    <Composition id="Short" component={Scene} durationInFrames={5 * FPS} fps={FPS} width={1080} height={1920} defaultProps={defaultProps} />
    <Composition id="Wide" component={Scene} durationInFrames={5 * FPS} fps={FPS} width={1920} height={1080} defaultProps={defaultProps} />
  </>
)
