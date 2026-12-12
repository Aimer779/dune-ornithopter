// Render on the GPU of a local browser with deterministic frame timing.
// Usage: node render-show.mjs <output.mp4> [width] [samples] [first] [end] [fps]
// first and end are inclusive/exclusive frame numbers for partial proofs.
import { build } from 'esbuild'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { showDuration } from './demo.js'

const [file, size = 3840, taps = 24, begin = 0, limit, rate = 60] = process.argv.slice(2)
if (!file?.endsWith('.mp4') || existsSync(file) || !existsSync(dirname(resolve(file))))
  throw Error('Choose a new .mp4 file in an existing directory')
const width = Number(size),
  height = (width * 9) / 16,
  samples = Number(taps)
const first = Number(begin),
  fps = Number(rate),
  end = Number(limit ?? fps * showDuration)
if (
  ![width, height, samples, first, end, fps].every(Number.isInteger) ||
  width % 32 ||
  width < 320 ||
  width > 7680 ||
  samples < 1 ||
  samples > 128 ||
  fps < 1 ||
  fps > 120 ||
  first < 0 ||
  end <= first ||
  end > showDuration * fps
)
  throw Error('Invalid dimensions, samples, frame range or frame rate')
const encoder = process.env.SHOW_ENCODER ?? 'h264_nvenc'
const nv = encoder === 'h264_nvenc'
if (!nv && encoder !== 'libx264') throw Error('Use h264_nvenc or libx264')
const params = { width, height, samples, first, end, fps }
const here = dirname(fileURLToPath(import.meta.url))
const code = (
  await build({
    stdin: {
      resolveDir: here,
      contents: "import {record} from './cinema.js';record(" + JSON.stringify(params) + ')',
    },
    bundle: true,
    platform: 'browser',
    minify: true,
    target: 'es2022',
    write: false,
  })
).outputFiles[0].text
const embed = (id) =>
  '<script type="application/octet-stream" id="' +
  id +
  '">' +
  readFileSync(resolve(here, '../../build/fly/' + id + '.glb.gz')).toString('base64') +
  '</script>'
const html =
  '<!doctype html><meta charset=utf-8><title>Flight</title><link rel=icon href=data:,><style>*{margin:0}body{background:black}canvas{display:block;width:100vw;height:100vh;object-fit:contain}</style><body>' +
  embed('lite') +
  embed('detail') +
  '<script>' +
  code.replaceAll('</script', '<\\/script') +
  '</script>'
const profile = nv
  ? [
      '-preset',
      'p7',
      '-tune',
      'hq',
      '-rc',
      'vbr',
      '-cq',
      '14',
      '-b:v',
      '0',
      '-bf',
      '3',
      '-spatial_aq',
      '1',
      '-temporal-aq',
      '1',
    ]
  : ['-preset', 'medium', '-crf', '14']
const video = spawn(
  'ffmpeg',
  [
    '-hide_banner',
    '-loglevel',
    'error',
    '-n',
    '-f',
    'rawvideo',
    '-pixel_format',
    'rgba',
    '-video_size',
    width + 'x' + height,
    '-framerate',
    String(fps),
    '-i',
    'pipe:0',
    '-an',
    '-vf',
    'vflip,scale=out_color_matrix=bt709:in_range=full:out_range=limited:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-color_range',
    'tv',
    '-c:v',
    encoder,
    '-profile:v',
    'high',
    ...profile,
    '-g',
    String(fps * 2),
    // Keep VUI and container colour tags consistent across GPU drivers.
    '-bsf:v',
    'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1',
    '-movflags',
    '+faststart',
    resolve(file),
  ],
  { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true },
)
const key = '/' + randomBytes(20).toString('hex') + '/'
let index = first,
  active = false,
  started = 0,
  timer,
  origin,
  stopped = false
function fail(reason) {
  if (stopped) return
  stopped = true
  console.error('Stopped at frame', index, reason)
  clearTimeout(timer)
  process.exitCode = 1
  video.stdin.destroy()
  server.close()
}
function arm() {
  clearTimeout(timer)
  timer = setTimeout(() => fail('No input for 3 minutes'), 180000)
}
// Bind only to loopback. A single sequential writer with bounded frame size
// is all the encoder accepts. The HTML has no references outside this origin.
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.url === key && req.method === 'GET' && !started) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(html)
    arm()
    return
  }
  if (req.method !== 'POST' || req.headers.origin !== origin || !req.url.startsWith(key) || stopped) {
    res.writeHead(404).end()
    return
  }
  try {
    if (req.url === key + 'error') {
      const data = []
      for await (const chunk of req) {
        data.push(chunk)
        if (data.length > 2) break
      }
      throw Error(Buffer.concat(data).toString().slice(0, 1500))
    }
    if (
      active ||
      index >= end ||
      req.url !== key + index ||
      Number(req.headers['content-length']) !== width * height * 4
    ) {
      res.writeHead(409).end()
      return
    }
    active = true
    if (!started) started = performance.now()
    arm()
    let bytes = 0
    for await (const chunk of req) {
      bytes += chunk.length
      if (!video.stdin.write(chunk)) await once(video.stdin, 'drain')
    }
    if (bytes !== width * height * 4) throw Error('Truncated frame')
    index++
    if (index % fps === 0 || index === end || index === first + 1)
      console.log(
        index + '/' + end,
        (((index - first) * 1000) / (performance.now() - started)).toFixed(2) + ' fps',
      )
    active = false
    res.writeHead(204).end()
    if (index === end) {
      clearTimeout(timer)
      video.stdin.end()
      server.close()
    }
  } catch (e) {
    res.writeHead(500).end()
    fail(e)
  }
})
video.stdin.on('error', fail)
video.on('error', fail)
video.on('close', (code) => {
  if (code !== 0 || index !== end) fail('Encoder exit ' + code)
  else if (!stopped) console.log('Encoded', end - first, 'frames.', resolve(file))
})
server.listen(0, '127.0.0.1', () => {
  origin = 'http://127.0.0.1:' + server.address().port
  console.log(origin + key)
  arm()
})
