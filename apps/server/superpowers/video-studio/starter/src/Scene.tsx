// An editable opening shot. Put the subject above the copy on a phone and beside it in wide video.
import React from 'react'
import { AbsoluteFill, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import { fitTextOnNLines } from '@remotion/layout-utils'

export interface SceneProps {
  title: string
  subtitle: string
  background: string
  accent: string
  image?: string
  clip?: string
}

// A moving record sleeve for the example. Replace it with the subject of the video.
const RecordArt: React.FC<{ accent: string }> = ({ accent }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const angle = frame * 36 / fps
  return (
    <svg viewBox="0 0 720 720" width="100%" height="100%">
      <g transform={`rotate(${angle} 360 360)`} fill="none" stroke={accent} strokeWidth={8}>
        {Array.from({ length: 28 }, (_, i) => (
          <circle key={i} cx={360 + 5 * i} cy={360} r={348 - 10 * i} />
        ))}
      </g>
      <circle cx={360} cy={360} r={66} fill="white" />
      <circle cx={360} cy={360} r={14} fill={accent} />
    </svg>
  )
}

const fontFamily = 'Helvetica, Arial, sans-serif'

export const Scene: React.FC<SceneProps> = ({ title, subtitle, background, accent, image, clip }) => {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const tall = height > width
  const copyWidth = tall ? 820 : 800
  const type = (text: string, fontWeight: number, maxFontSize: number) =>
    fitTextOnNLines({ text, fontFamily, fontWeight, maxFontSize, maxBoxWidth: copyWidth, maxLines: 2 })
  const heading = type(title, 800, 172)
  const caption = type(subtitle, 400, 56)
  const enter = spring({ frame, fps, config: { damping: 22 } })
  const reveal = interpolate(frame, [fps * 0.3, fps], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const media: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'contain' }

  return (
    <AbsoluteFill style={{
      background, color: 'white', fontFamily, flexDirection: tall ? 'column' : 'row-reverse',
      alignItems: 'center', justifyContent: 'center', gap: tall ? 84 : 120,
      paddingBottom: tall ? 240 : 0, paddingRight: tall ? 56 : 0,
    }}>
      <div style={{ width: 720, height: 720, transform: `translateY(${(1 - enter) * 48}px)` }}>
        {clip ? <OffthreadVideo src={staticFile(clip)} style={media} />
          : image ? <Img src={staticFile(image)} style={media} />
          : <RecordArt accent={accent} />}
      </div>
      <div style={{ width: copyWidth, whiteSpace: 'pre', textAlign: tall ? 'center' : 'left' }}>
        <div style={{ fontSize: heading.fontSize, fontWeight: 800, lineHeight: 1.04 }}>
          {heading.lines.join('\n')}
        </div>
        <div style={{ width: 160 * enter, height: 12, margin: tall ? '36px auto' : '36px 0', background: accent }} />
        <div style={{ fontSize: caption.fontSize, opacity: reveal, lineHeight: 1.18 }}>
          {caption.lines.join('\n')}
        </div>
      </div>
    </AbsoluteFill>
  )
}
