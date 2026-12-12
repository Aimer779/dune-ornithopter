import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'

const $=q=>document.querySelector(q)
const stages=[[0,'开舱'],[2.25,'停放'],[5,'展翼'],[9.6,'飞行'],[14.5,'着陆'],[17.88,'分解']]
const cues=[1.28,3.46,5.91,13.13,16.43,20]
const notice=$('#notice')
async function show(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.045,320)
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.134
  renderer.setPixelRatio(Math.min(1.7,window.devicePixelRatio))
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  $('#stage').appendChild(renderer.domElement)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.maxPolarAngle=Math.PI*.934
  controls.minDistance=1.1;controls.maxDistance=155
  controls.enableDamping=true;controls.dampingFactor=.148
  controls.zoomToCursor=true
  const env=new RoomEnvironment()
  const pmrem=new T.PMREMGenerator(renderer)
  scene.environment=pmrem.fromScene(env,.044).texture
  scene.environmentIntensity=.76
  env.dispose();pmrem.dispose()
  function sun(at,power,color,shadow=false){
    const l=new T.DirectionalLight(color,power)
    l.position.set(...at);l.target.position.x=8
    l.castShadow=shadow
    if(shadow){
      Object.assign(l.shadow.camera,{left:-24,right:24,bottom:-22,top:22,near:.3,far:92})
      l.shadow.mapSize.set(2048,2048);l.shadow.normalBias=.022;l.shadow.bias=-.00018
    }
    scene.add(l,l.target)
  }
  sun([-11,26,12],2.077,0xffdfb4,true)
  sun([8,11,-19],3.82,0xffca93)
  sun([4,5,19],.826,0xb9dcff)
  const shadow=new T.Mesh(new T.PlaneGeometry(98,98),new T.ShadowMaterial({opacity:.32}))
  shadow.rotation.x=-Math.PI/2;shadow.position.set(11,-.014,0);scene.add(shadow);shadow.receiveShadow=true
  const floor=new T.Group();scene.add(floor);floor.position.x=10.4
  for(const r of [7.91,12.83,13.07]){
    const ring=new T.Mesh(new T.RingGeometry(r,r+.015,240),new T.MeshBasicMaterial({color:0xfed29b,transparent:true,opacity:.224,depthWrite:false}))
    ring.rotation.x=-Math.PI/2;floor.add(ring)
  }
  const ticks=[]
  for(let i=0;i<144;i++){
    const a=i*Math.PI/72
    for(const r of [13.127,13.23+(i%6?0:.204)])ticks.push(Math.sin(a)*r,0,Math.cos(a)*r)
  }
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(ticks,3))
  floor.add(new T.LineSegments(geom,new T.LineBasicMaterial({transparent:true,color:0xf3c183,opacity:.286})))
  const raw=$('#payload').textContent
  const arr=Uint8Array.fromBase64?Uint8Array.fromBase64(raw):Uint8Array.from(atob(raw),c=>c.charCodeAt(0))
  const gltf=await new GLTFLoader().parseAsync(arr.buffer,'')
  $('#payload').remove()
  const ship=gltf.scene;scene.add(ship)
  const clip=gltf.animations[0]
  const mixer=new T.AnimationMixer(ship)
  const act=mixer.clipAction(clip);act.setLoop(T.LoopOnce,1);act.clampWhenFinished=true;act.play()
  const rig=ship.children[0], mats=new Set()
  ship.traverse(o=>{
    if(!o.isMesh)return
    o.castShadow=true;o.receiveShadow=true
    const m=o.material
    if(mats.has(m))return
    mats.add(m)
    if(m.transparent){m.depthWrite=false;m.opacity=.641;m.color.setRGB(.022,.064,.081);m.envMapIntensity=.29;m.side=T.DoubleSide}
    else if(!m.emissive?.getHex()){
      m.onBeforeCompile=shader=>{
        shader.vertexShader='varying vec3 vPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPoint=position;')
        shader.fragmentShader=`varying vec3 vPoint;
        float hash(vec3 v){v=fract(v*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
        float pattern(vec3 v){
          vec3 k=floor(v), d=fract(v); d=d*d*(3.-2.*d);
          return mix(mix(mix(hash(k),hash(k+vec3(1,0,0)),d.x),mix(hash(k+vec3(0,1,0)),hash(k+vec3(1,1,0)),d.x),d.y),
            mix(mix(hash(k+vec3(0,0,1)),hash(k+vec3(1,0,1)),d.x),mix(hash(k+vec3(0,1,1)),hash(k+vec3(1,1,1)),d.x),d.y),d.z);
        }\n`+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        float wear=pattern(2.6*vPoint)*.43+pattern(8.5*vPoint)*.23+pattern(33.*vPoint)*.24+pattern(110.*vPoint)*.10;
        diffuseColor.rgb *= .689+.73*wear;`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+(wear-.5)*.297,.076,.941);`)
      }
    }
  })
  const buttons=stages.map(([t,label],i)=>{
    const b=document.createElement('button');b.innerHTML='<b>0'+(i+1)+'</b>'+label
    $('nav').insertBefore(b,$('.hint'));b.onclick=()=>{pause();seek(t);reset()}
    return b
  })
  let playing=false,time=2.25,last=performance.now(),dirty=true,previousDistance=1
  function seek(t){
    time=t
    act.paused=true;act.time=t;mixer.update(0)
    $('#timeline').value=t;$('#timeline').style.setProperty('--position',(5*t)+'%')
    $('#readout').value=t.toFixed(2).padStart(5,'0')
    const j=t===20?0:cues.findIndex(x=>x>t)
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===j))
    dirty=true
  }
  function framing(){
    const blend=(a,b)=>T.MathUtils.smoothstep(time,a,b)
    const flight=blend(2.67,4.98)*(1-blend(14.459,16.01))
    const detail=blend(16.01,17.49)*(1-blend(18.16,19.48))
    const centre=new T.Vector3(12.4-1.38*flight+1.84*detail,1.407+rig.position.y+.254*flight-1.036*detail,0)
    const width=33.945+31.355*flight+11.27*detail
    return [centre,Math.max(width/(2*Math.tan(33*Math.PI/360)*camera.aspect),32.36+flight*25.47+detail*9.35),flight]
  }
  let prev,prevAngle
  function reset(){
    const [p,d,stretch]=framing()
    controls.target.copy(p);camera.position.set(-.664,.241,.86).applyAxisAngle(new T.Vector3(0,1,0),-.559*stretch).normalize().multiplyScalar(d).add(p)
    prev=p;prevAngle=stretch;previousDistance=d;controls.update();dirty=true
  }
  function follow(){
    const [p,d,stretch]=framing()
    const offset=camera.position.clone().sub(controls.target).multiplyScalar(d/previousDistance).applyAxisAngle(new T.Vector3(0,1,0),-.559*(stretch-prevAngle))
    controls.target.add(p.clone().sub(prev));camera.position.copy(controls.target).add(offset)
    prev=p;prevAngle=stretch;previousDistance=d
  }
  function pause(){
    playing=false;$('#mark').setAttribute('d','M8 5 19 12 8 19Z');$('#play').setAttribute('aria-label','播放')
  }
  function toggle(){
    if(playing){pause();return}
    playing=true;last=performance.now()
    $('#mark').setAttribute('d','M7 5H10V19H7ZM14 5H17V19H14Z');$('#play').setAttribute('aria-label','暂停')
  }
  $('#timeline').oninput=e=>{pause();seek(Number(e.target.value));follow()}
  $('#home').onclick=reset;$('#play').onclick=toggle
  $('#wire').onclick=()=>{
    const on=$('#wire').getAttribute('aria-pressed')!=='true'
    $('#wire').setAttribute('aria-pressed',on)
    for(const m of mats)m.wireframe=on
    shadow.visible=!on;dirty=true
  }
  $('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
  window.addEventListener('keydown',e=>{
    if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();toggle()}
  })
  function resize(){
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
    renderer.setSize(innerWidth,innerHeight);reset()
  }
  window.addEventListener('resize',resize)
  controls.addEventListener('change',()=>dirty=true)
  seek(time);resize()
  function draw(now){
    const dt=Math.min(.096,(now-last)/1000);last=now
    if(playing){seek((time+dt)%20);follow()}
    controls.update()
    shadow.visible=camera.position.y>0&&$('#wire').getAttribute('aria-pressed')!=='true'
    floor.visible=camera.position.y>0
    if(dirty){renderer.render(scene,camera);dirty=false}
    requestAnimationFrame(draw)
  }
  draw(last);notice.hidden=true
}
show().catch(e=>{notice.textContent='无法加载三维视图，请检查浏览器的 WebGL 2 支持。';console.error(e)})
