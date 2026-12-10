// One scene: a title that springs in, a line under it, and a subtitle that fades in after. Every
// value comes from the frame being drawn, so each frame always looks the same.
import React from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'

export interface SceneProps {
  title: string
  subtitle: string
  background: string
  accent: string
}

export const Scene: React.FC<SceneProps> = ({ title, subtitle, background, accent }) => {
  const frame = useCurrentFrame()
  const { fps, width, height, durationInFrames } = useVideoConfig()
  const tall = height > width

  const pop = spring({ frame, fps, config: { damping: 12 } })
  const line = interpolate(frame, [0.4 * fps, 1.2 * fps], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const subtitleIn = interpolate(frame, [fps, 1.6 * fps], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  // Everything fades out over the last half second.
  const out = interpolate(frame, [durationInFrames - 0.5 * fps, durationInFrames - 1], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })

  return (
    <AbsoluteFill style={{ background, justifyContent: 'center', alignItems: 'center', fontFamily: 'Helvetica, Arial, sans-serif', opacity: out }}>
      <div style={{ textAlign: 'center', padding: tall ? 80 : 120 }}>
        <div style={{ color: 'white', fontSize: tall ? 150 : 170, fontWeight: 800, transform: `scale(${pop})`, lineHeight: 1.05 }}>{title}</div>
        <div style={{ height: 14, width: `${line * (tall ? 60 : 40)}%`, margin: '48px auto', borderRadius: 7, background: accent }} />
        <div style={{ color: 'white', fontSize: tall ? 64 : 72, opacity: subtitleIn, transform: `translateY(${(1 - subtitleIn) * 30}px)` }}>{subtitle}</div>
      </div>
    </AbsoluteFill>
  )
}
