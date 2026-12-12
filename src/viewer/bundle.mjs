import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as save } from 'node:fs'
const dir = '../../build/fly/'
const { outputFiles } = await build({
  entryPoints: ['app.js'],
  outdir: 'dist',
  bundle: true,
  loader: { '.webp': 'dataurl' },
  target: 'es2022',
  minify: true,
  write: false,
  legalComments: 'inline',
})
const code = outputFiles.find((f) => f.path.endsWith('.js')).text
const css = outputFiles.find((f) => f.path.endsWith('.css')).text
const license = read('node_modules/three/LICENSE', 'utf8')
const page = read('flight.html', 'utf8')
  .replace('/*CSS*/', () => css)
  // Git checkouts and locally edited Windows templates must pack identically.
  .replaceAll('\r\n', '\n')
  .replace('__CODE__', () => code)
  .replace('__LITE__', () => read(dir + 'lite.glb.gz').toString('base64'))
  .replace('__DETAIL__', () => read(dir + 'detail.glb.gz').toString('base64'))
save('../../Ornithopter.html', page + '\n<!-- Three.js\n' + license + '\n-->\n')
console.log('Packed', Math.round(page.length / 100000) / 10, 'MB')
