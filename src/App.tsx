import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { Environment, Grid, OrbitControls } from '@react-three/drei'
import { Box, Circle, Cone, Cylinder, Download, Eye, EyeOff, FolderOpen, Grid3X3, Layers3, Lightbulb, Maximize2, Menu, MousePointer2, Move3D, Plus, Rotate3D, Save, Settings2, Sparkles, Trash2, Undo2, Redo2, X, Cuboid, ChevronDown, Check, PanelRight, Palette, Camera, Search, SlidersHorizontal } from 'lucide-react'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'

type Item = { id: string; name: string; kind: string; position: [number,number,number]; rotation: [number,number,number]; scale: [number,number,number]; color: string; visible: boolean }
const initial: Item[] = [{ id:'cube-1', name:'Cube', kind:'box', position:[0,0.5,0], rotation:[0,0,0], scale:[1,1,1], color:'#a8b6aa', visible:true }]
const uid = () => Math.random().toString(36).slice(2,9)
function MeshObject({ item, selected, onSelect }: { item: Item; selected: boolean; onSelect: () => void }) {
  const ref = useRef<THREE.Mesh>(null)
  const geometry = useMemo(() => {
    switch(item.kind) {
      case 'sphere': return new THREE.SphereGeometry(.65,32,24)
      case 'cylinder': return new THREE.CylinderGeometry(.55,.55,1.2,32)
      case 'cone': return new THREE.ConeGeometry(.65,1.3,32)
      case 'torus': return new THREE.TorusGeometry(.55,.18,16,48)
      case 'plane': return new THREE.BoxGeometry(2,.04,2)
      default: return new THREE.BoxGeometry(1,1,1)
    }
  },[item.kind])
  useEffect(()=>()=>geometry.dispose(),[geometry])
  return <mesh ref={ref} geometry={geometry} position={item.position} rotation={item.rotation} scale={item.scale} visible={item.visible} onClick={e=>{e.stopPropagation();onSelect()}} castShadow receiveShadow>
    <meshStandardMaterial color={item.color} roughness={.62} metalness={.12} />
    {selected && <mesh scale={1.035}><boxGeometry args={[1,1,1]}/><meshBasicMaterial color="#b8f36b" wireframe transparent opacity={.35}/></mesh>}
  </mesh>
}
function Scene({ items, selected, setSelected }: { items:Item[]; selected:string|null; setSelected:(id:string|null)=>void }) {
  return <Canvas shadows camera={{position:[5,4,7],fov:45}} dpr={[1,1.6]} gl={{antialias:true, powerPreference:'high-performance'}} onPointerMissed={()=>setSelected(null)}>
    <color attach="background" args={['#171c19']} />
    <ambientLight intensity={.65}/><directionalLight position={[5,8,4]} intensity={2.1} castShadow shadow-mapSize={[1024,1024]}/>
    <Suspense fallback={null}><Environment preset="city"/></Suspense>
    <Grid infiniteGrid cellSize={1} sectionSize={5} cellColor="#303a33" sectionColor="#536052" fadeDistance={35} position={[0,-.025,0]}/>
    {items.map(item=><MeshObject key={item.id} item={item} selected={item.id===selected} onSelect={()=>setSelected(item.id)}/>)}
    <OrbitControls makeDefault minDistance={2} maxDistance={35} enableDamping dampingFactor={.08}/>
  </Canvas>
}
export default function App() {
  const [items,setItems]=useState<Item[]>(()=>{try{return JSON.parse(localStorage.getItem('riw3d-scene')||'null')||initial}catch{return initial}})
  const [selected,setSelected]=useState<string|null>(items[0]?.id||null)
  const [tool,setTool]=useState('select')
  const [panel,setPanel]=useState<'scene'|'properties'>('properties')
  const [mobileTab,setMobileTab]=useState<'scene'|'create'|'settings'>('create')
  const [showCreate,setShowCreate]=useState(false)
  const [saved,setSaved]=useState(true)
  const [toast,setToast]=useState('')
  const active=items.find(x=>x.id===selected)||null
  const notify=(s:string)=>{setToast(s);window.setTimeout(()=>setToast(''),2200)}
  useEffect(()=>{localStorage.setItem('riw3d-scene',JSON.stringify(items));setSaved(true)},[items])
  const addObject=(kind:string)=>{const name=kind[0].toUpperCase()+kind.slice(1);const item:Item={id:uid(),name,kind,position:[items.length%3-1,.55,Math.floor(items.length/3)],rotation:[0,0,0],scale:[1,1,1],color:'#a8b6aa',visible:true};setItems(v=>[...v,item]);setSelected(item.id);setShowCreate(false);setMobileTab('settings');notify(name+' añadido')}
  const update=(key:keyof Item,value:any)=>{if(!active)return;setItems(v=>v.map(x=>x.id===active.id?{...x,[key]:value}:x))}
  const updateAxis=(key:'position'|'rotation'|'scale',axis:number,value:number)=>{if(!active)return;const next=[...active[key]] as [number,number,number];next[axis]=value;update(key,next)}
  const save=()=>{localStorage.setItem('riw3d-scene',JSON.stringify(items));setSaved(true);notify('Proyecto guardado en este dispositivo')}
  const remove=()=>{if(!active)return;setItems(v=>v.filter(x=>x.id!==active.id));setSelected(null);notify('Objeto eliminado')}
  const exportGLB=async()=>{try{const scene=new THREE.Scene();for(const item of items){const geo=item.kind==='sphere'?new THREE.SphereGeometry(.65,32,24):item.kind==='cylinder'?new THREE.CylinderGeometry(.55,.55,1.2,32):item.kind==='cone'?new THREE.ConeGeometry(.65,1.3,32):item.kind==='torus'?new THREE.TorusGeometry(.55,.18,16,48):new THREE.BoxGeometry(item.kind==='plane'?2:1,item.kind==='plane'?.04:1,item.kind==='plane'?2:1);const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:item.color,roughness:.62,metalness:.12}));mesh.name=item.name;mesh.position.set(...item.position);mesh.rotation.set(...item.rotation);mesh.scale.set(...item.scale);mesh.visible=item.visible;scene.add(mesh)}const data=await new GLTFExporter().parseAsync(scene,{binary:true});const blob=new Blob([data as ArrayBuffer],{type:'model/gltf-binary'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='riw-model.glb';a.click();URL.revokeObjectURL(a.href);notify('Modelo GLB exportado')}catch{notify('No se pudo exportar el modelo')}}
  return <main className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-mark">R</div><div><b>RIW <span>3D</span></b><small>STUDIO / PREVIEW</small></div></div><div className="project-name"><span className="status-dot"/><span>Untitled project</span><ChevronDown size={14}/></div><div className="top-actions"><button className="icon-btn" onClick={save} aria-label="Guardar"><Save size={17}/></button><button className="icon-btn" onClick={exportGLB} aria-label="Exportar"><Download size={17}/></button><button className="profile">J</button></div></header>
    <section className="workspace">
      <aside className="desktop-rail"><button className={tool==='select'?'active':''} onClick={()=>setTool('select')}><MousePointer2/></button><button className={tool==='translate'?'active':''} onClick={()=>setTool('translate')}><Move3D/></button><button className={tool==='rotate'?'active':''} onClick={()=>setTool('rotate')}><Rotate3D/></button><button className={tool==='scale'?'active':''} onClick={()=>setTool('scale')}><Maximize2/></button><div className="rail-spacer"/><button onClick={()=>setPanel('scene')}><Layers3/></button><button onClick={()=>setPanel('properties')}><SlidersHorizontal/></button></aside>
      <section className="viewport-wrap"><div className="viewport-head"><div><span className="eyebrow">3D VIEWPORT</span><strong>Scene editor</strong></div><div className="viewport-tools"><span className="live-pill"><i/> LIVE</span><button className="mini-btn" onClick={()=>notify('Vista centrada')}><Maximize2 size={15}/></button></div></div><div className="viewport"><Scene items={items} selected={selected} setSelected={setSelected}/><div className="view-cube"><span>TOP</span><b>Y</b><small>X&nbsp; Z</small></div><div className="viewport-hint"><MousePointer2 size={13}/> Arrastra para orbitar · Pellizca para zoom</div><div className="viewport-count">{items.length} OBJECTS</div></div><div className="viewport-footer"><span><i className="green-dot"/> {saved?'Saved':'Unsaved changes'}</span><span>Perspective&nbsp; · &nbsp;1.0x</span></div></section>
      <aside className="side-panel"><div className="panel-tabs"><button className={panel==='scene'?'chosen':''} onClick={()=>setPanel('scene')}><Layers3 size={15}/> Scene</button><button className={panel==='properties'?'chosen':''} onClick={()=>setPanel('properties')}><Settings2 size={15}/> Properties</button></div>
        {panel==='scene'?<div className="scene-list"><div className="panel-title">OUTLINER <span>{items.length}</span></div>{items.map(it=><div className={'scene-row '+(selected===it.id?'selected':'')} key={it.id}><button onClick={()=>setSelected(it.id)}><Cuboid size={15}/>{it.name}</button><button className="visibility" onClick={()=>setItems(v=>v.map(x=>x.id===it.id?{...x,visible:!x.visible}:x))}>{it.visible?<Eye size={14}/>:<EyeOff size={14}/>}</button></div>)}</div>:<div className="properties"><div className="panel-title">TRANSFORM</div>{active?<><div className="selected-object"><Cuboid size={17}/><b>{active.name}</b><span>Mesh</span></div>{(['position','rotation','scale'] as const).map((key)=><div className="axis-group" key={key}><label>{key.toUpperCase()}</label><div className="axis-fields">{active[key].map((v,i)=><label key={i}><span>{'XYZ'[i]}</span><input type="number" step={key==='rotation'?0.1:0.1} value={Number(v.toFixed(2))} onChange={e=>updateAxis(key,i,Number(e.target.value))}/></label>)}</div></div>)}<div className="panel-title material-title">MATERIAL</div><label className="color-field"><span>Base color</span><input type="color" value={active.color} onChange={e=>update('color',e.target.value)}/><code>{active.color.toUpperCase()}</code></label><button className="delete-btn" onClick={remove}><Trash2 size={15}/> Delete object</button></>:<div className="empty-state">Selecciona un objeto para editar sus propiedades.</div>}</div>}
      </aside>
    </section>
    <footer className="bottom-bar"><button onClick={()=>setMobileTab('scene')} className={mobileTab==='scene'?'current':''}><Layers3/><span>Scene</span></button><button onClick={()=>{setShowCreate(true);setMobileTab('create')}} className="add-main"><Plus/><span>Create</span></button><button onClick={()=>setMobileTab('settings')} className={mobileTab==='settings'?'current':''}><SlidersHorizontal/><span>Tools</span></button><button onClick={save}><Save/><span>Save</span></button></footer>
    {mobileTab!=='create'&&<div className="mobile-panel"><div className="mobile-panel-head"><b>{mobileTab==='scene'?'Scene hierarchy':'Object properties'}</b><button className="icon-btn" onClick={()=>setMobileTab('create')}><X size={17}/></button></div>{mobileTab==='scene'?<div className="mobile-scene-list">{items.map(it=><div className={'scene-row '+(selected===it.id?'selected':'')} key={it.id}><button onClick={()=>{setSelected(it.id);setMobileTab('settings')}}><Cuboid size={15}/>{it.name}</button><button className="visibility" onClick={()=>setItems(v=>v.map(x=>x.id===it.id?{...x,visible:!x.visible}:x))}>{it.visible?<Eye size={14}/>:<EyeOff size={14}/>}</button></div>)}</div>:<div className="properties">{active?<><div className="selected-object"><Cuboid size={17}/><b>{active.name}</b><span>Mesh</span></div>{(['position','rotation','scale'] as const).map(key=><div className="axis-group" key={key}><label>{key.toUpperCase()}</label><div className="axis-fields">{active[key].map((v,i)=><label key={i}><span>{'XYZ'[i]}</span><input type="number" step={0.1} value={Number(v.toFixed(2))} onChange={e=>updateAxis(key,i,Number(e.target.value))}/></label>)}</div></div>)}<div className="panel-title material-title">MATERIAL</div><label className="color-field"><span>Base color</span><input type="color" value={active.color} onChange={e=>update('color',e.target.value)}/><code>{active.color.toUpperCase()}</code></label><button className="delete-btn" onClick={remove}><Trash2 size={15}/> Delete object</button></>:<div className="empty-state">Select an object in the scene to edit it.</div>}</div>}</div>}
    {showCreate&&<div className="sheet-backdrop" onClick={()=>setShowCreate(false)}><div className="create-sheet" onClick={e=>e.stopPropagation()}><div className="sheet-handle"/><div className="sheet-heading"><div><span className="eyebrow">ADD TO SCENE</span><h2>Create object</h2></div><button className="icon-btn" onClick={()=>setShowCreate(false)}><X/></button></div><div className="create-grid">{[{k:'box',n:'Cube',s:'Basic geometry'},{k:'sphere',n:'Sphere',s:'Smooth surface'},{k:'cylinder',n:'Cylinder',s:'Round primitive'},{k:'cone',n:'Cone',s:'Tapered shape'},{k:'torus',n:'Torus',s:'Ring geometry'},{k:'plane',n:'Plane',s:'Flat surface'}].map(o=><button className="create-card" key={o.k} onClick={()=>addObject(o.k)}><div className="primitive-icon"><Cuboid size={22}/></div><b>{o.n}</b><small>{o.s}</small></button>)}</div></div></div>}
    {toast&&<div className="toast"><Check size={15}/>{toast}</div>}
  </main>
}