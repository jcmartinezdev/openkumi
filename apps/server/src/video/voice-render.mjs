// Only this networkless child loads the native speech engine. Its input is a private job file.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const { engine, voice, model, lines, speed, pause } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const sherpa = createRequire(path.join(engine, 'package.json'))('sherpa-onnx-node')
const vits = {
  model: path.join(voice, `${model}-medium.onnx`),
  tokens: path.join(voice, 'tokens.txt'),
  dataDir: path.join(voice, 'espeak-ng-data'),
}
const tts = new sherpa.OfflineTts({ model: { vits, numThreads: 2, provider: 'cpu', debug: 0 } })
const sampleRate = tts.sampleRate
const gap = Math.round(pause * sampleRate)
let length = 0
const parts = lines.map((text, i) => {
  const { samples } = tts.generate({ text, speed, sid: 0 })
  if (!samples.length) throw new Error(`No speech for line ${i + 1}.`)
  const offset = length + (i ? gap : 0)
  length = offset + samples.length
  if (length > sampleRate * 1800) throw new Error('Split narration over 30 minutes into sections.')
  return { samples, offset }
})
const samples = new Float32Array(length)
const times = parts.map((part) => {
  samples.set(part.samples, part.offset)
  return [part.offset / sampleRate, (part.offset + part.samples.length) / sampleRate]
})
sherpa.writeWave('voice.wav', { samples, sampleRate })
console.log(JSON.stringify(times))
