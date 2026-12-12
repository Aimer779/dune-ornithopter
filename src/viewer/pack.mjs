import {build} from 'esbuild'
import {readFileSync as read,writeFileSync as save} from 'node:fs'
const code=(await build({entryPoints:['viewer.js'],bundle:true,target:'es2020',minify:true,write:false,legalComments:'inline'})).outputFiles[0].text
const bytes=read('../../model/Atreides.glb')
const license=read('node_modules/three/LICENSE','utf8')
const page=read('index.html','utf8').replace('__CODE__',()=>code).replace('__GLB__',()=>bytes.toString('base64'))
save('../../Viewer.html',page+'\n<!-- Three.js\n'+license+'\n-->\n')
