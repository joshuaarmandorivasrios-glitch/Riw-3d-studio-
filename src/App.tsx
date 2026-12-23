import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Grid, Line, OrbitControls, TransformControls } from '@react-three/drei'
import { Download, Eye, EyeOff, Layers3, Maximize2, MousePointer2, Move3D, Plus, Rotate3D, Save, Settings2, Trash2, Undo2, Redo2, X, Cuboid, ChevronDown, Check, SlidersHorizontal, Copy, FileJson, Upload, Pencil, FolderOpen, ImagePlus } from 'lucide-react'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { gridFillBoundaryLoop, bisectMesh, knifeCutCoplanarPatch, knifeCutFacePolyline, knifeCutCoplanarPatchPolyline, knifeCutSurfacePolyline, assignFaceMaterial, deleteSelectedFaces, deleteSelectedVertices, deleteSelectedEdges, separateSelectedFaces as separateMeshFaces, bevelFaces, fillBoundaryLoop, bridgeBoundaryLoops, dissolveCoplanarEdges, flipSelectedFaces, recalculateClosedMeshNormals, inspectMeshDiagnostics, triangulateSelectedFaces, createBoxMesh, extrudeFaces, faceIdForTriangle, insetFaces, loopCutEdge, moveVertices, moveVerticesProportionally, slideVertices, mergeVertices, mergeVerticesByDistance, rebuildEdges, removeLooseVertices, splitEdges, setFaceUVs, planarUnwrapFaces, transformFaceUVs, setEdgeSeams, preserveEdgeSeams, unwrapSeamIslands, getUvIslandFaceGroups, inspectUvOverlaps, packUvIslands, projectCurvedUVs, sculptMesh, sculptMeshStroke, slideEdgeLoop, simplifyCollinearVertices, mergeCoplanarTriangles, triangulateMesh, validateMeshData, type MeshData, type MeshFace, type Vec2, type Vec3, type SculptBrush } from './geometry/mesh'
import { getBoundaryEdgeSelection, getBoundaryVertexSelection, getConnectedEdgeSelection, getConnectedVertexSelection, getEdgeLoopSelection, getEdgeRingSelection, getLooseVertexSelection, getNonManifoldEdgeSelection, getNonManifoldVertexSelection, getSharpEdgeSelection, getSeamEdgeSelection, getSimilarFaceAreaSelection, getSimilarFaceMaterialSelection, getSimilarFaceNormalSelection, getVertexValenceSelection, growEdgeSelection, growFaceSelection, growVertexSelection, selectConnectedFaces, shrinkEdgeSelection, shrinkFaceSelection, shrinkVertexSelection, toggleIndexSelection } from './editor/selection'
import { useRiwMcpBridge } from './ai/mcp-bridge'
import { evaluateMeshModifiers, evaluateModifierOffsets, moveModifierInStack, type ObjectModifier } from './geometry/modifiers'
import { applyMultiObjectTransform, findNearestGeometryPoint, shouldCommitTransformDrag } from './editor/transforms'
import { createProjectDocument, loadProjectDocument, migrateLegacyProject, saveProjectDocument, saveRecoverySnapshot } from './editor/project-storage'

type MaterialTextureChannel = 'baseColor'|'roughness'|'metalness'|'normal'|'ao'
type MaterialSlot = { name: string; color: string; roughness: number; metalness: number; mapData?: string; mapName?: string; roughnessMapData?: string; roughnessMapName?: string; metalnessMapData?: string; metalnessMapName?: string; normalMapData?: string; normalMapName?: string; aoMapData?: string; aoMapName?: string }
type MaterialTextureSet = { map?: THREE.Texture; roughnessMap?: THREE.Texture; metalnessMap?: THREE.Texture; normalMap?: THREE.Texture; aoMap?: THREE.Texture }
type Item = { id: string; name: string; kind: string; materials?: MaterialSlot[]; position: [number,number,number]; rotation: [number,number,number]; scale: [number,number,number]; color: string; visible: boolean; imageData?: string; meshData?: MeshData; roughness?: number; metalness?: number; referenceView?: ReferenceView; collection?: string; modifiers?: ObjectModifier[] }
const initial: Item[] = [{ id:'cube-1', name:'Cube', kind:'box', position:[0,0.5,0], rotation:[0,0,0], scale:[1,1,1], color:'#a8b6aa', visible:true, collection:'Scene' }]
const uid = () => Math.random().toString(36).slice(2,9)
function createEditableMesh(item:Item):MeshData {
  if(item.meshData)return item.meshData
  if(item.kind==='reference')throw new Error('Reference images cannot be converted to editable meshes')
  let geometry:THREE.BufferGeometry
  switch(item.kind){
    case 'box':geometry=new THREE.BoxGeometry(1,1,1);break
    case 'sphere':geometry=new THREE.SphereGeometry(.65,24,16);break
    case 'cylinder':geometry=new THREE.CylinderGeometry(.55,.55,1.2,24);break
    case 'cone':geometry=new THREE.ConeGeometry(.65,1.3,24);break
    case 'torus':geometry=new THREE.TorusGeometry(.55,.18,12,32);break
    case 'plane':geometry=new THREE.BoxGeometry(2,.04,2);break
    default:throw new Error('This object type cannot be converted to an editable mesh')
  }
  try{return geometryToMeshData(geometry,item.name)}finally{geometry.dispose()}
}
function ensureSecondUv(geometry:THREE.BufferGeometry) {
  if(!geometry.getAttribute('uv2')||!geometry.getAttribute('uv1')) {
    const uv=geometry.getAttribute('uv')
    if(uv){if(!geometry.getAttribute('uv2'))geometry.setAttribute('uv2',uv.clone());if(!geometry.getAttribute('uv1'))geometry.setAttribute('uv1',uv.clone())}
  }
  return geometry
}
function applyMaterialGroups(geometry:THREE.BufferGeometry, faceIds:number[], mesh:MeshData, slotCount:number) {
  if(faceIds.length%3!==0)throw new Error('Triangulated face mapping is incomplete')
  let activeMaterial=-1
  let groupStart=0
  for(let triangle=0;triangle<faceIds.length/3;triangle++){
    const face=mesh.faces[faceIds[triangle]]
    if(!face)throw new Error('Triangulated face mapping references a missing polygon')
    const requested=face.materialIndex
    const materialIndex=Number.isInteger(requested)&&requested>=0&&requested<slotCount?requested:0
    const vertexStart=triangle*3
    if(activeMaterial===-1){activeMaterial=materialIndex;groupStart=vertexStart}
    else if(materialIndex!==activeMaterial){geometry.addGroup(groupStart,vertexStart-groupStart,activeMaterial);activeMaterial=materialIndex;groupStart=vertexStart}
  }
  if(activeMaterial!==-1)geometry.addGroup(groupStart,faceIds.length-groupStart,activeMaterial)
}
function geometryToMeshData(geometry:THREE.BufferGeometry,name:string):MeshData {
  const position=geometry.getAttribute('position')
  const uv=geometry.getAttribute('uv')
  if(!position||position.count<3)throw new Error('Primitive has no editable vertex data')
  const vertices:MeshData['vertices']=[]
  const vertexMap=new Map<string,number>()
  const sourceToVertex:number[]=[]
  for(let i=0;i<position.count;i++){
    const point:[number,number,number]=[position.getX(i),position.getY(i),position.getZ(i)]
    const key=point.map(value=>Math.round(value*1e6)).join(':')
    let index=vertexMap.get(key)
    if(index===undefined){index=vertices.length;vertices.push(point);vertexMap.set(key,index)}
    sourceToVertex[i]=index
  }
  const sourceIndices=geometry.index?Array.from(geometry.index.array):Array.from({length:position.count},(_,i)=>i)
  const faces:MeshData['faces']=[]
  for(let i=0;i+2<sourceIndices.length;i+=3){
    const source=[sourceIndices[i],sourceIndices[i+1],sourceIndices[i+2]]
    const indices=source.map(index=>sourceToVertex[index])
    if(new Set(indices).size!==3)continue
    faces.push({vertices:indices,uvs:source.map(index=>uv?([uv.getX(index),uv.getY(index)] as [number,number]):[0,0]),materialIndex:0})
  }
  const mesh:MeshData={name,vertices,edges:rebuildEdges(faces),faces}
  const result=validateMeshData(mesh)
  if(!result.valid)throw new Error('Primitive conversion failed: '+result.errors.join('; '))
  return mesh
}
type ToolMode = 'select' | 'translate' | 'rotate' | 'scale'
type CameraView = 'perspective' | 'front' | 'side' | 'top'
type ReferenceView = 'front' | 'side' | 'rear' | 'top' | 'interior'


function UVEditor({ mesh, faceIndices, onCommit, onSelectionChange }: { mesh: MeshData; faceIndices: number[]; onCommit: (mesh: MeshData) => void; onSelectionChange: (faces: number[]) => void }) {
  const [marquee,setMarquee]=useState<{x:number;y:number;width:number;height:number}|null>(null)
  const dragRef=useRef<{mode:'island'|'box';startX:number;startY:number;clientX:number;clientY:number;faces:number[];face:number|null;additive:boolean}|null>(null)
  const islandGroups=useMemo(()=>getUvIslandFaceGroups(mesh),[mesh])
  const islandByFace=useMemo(()=>new Map(islandGroups.flatMap(group=>group.map(face=>[face,group] as const))),[islandGroups])
  const overlapReport=useMemo(()=>{try{return {items:inspectUvOverlaps(mesh),error:''}}catch(error){return {items:[],error:error instanceof Error?error.message:'UV overlap inspection unavailable'}}},[mesh])
  const overlaps=overlapReport.items
  const overlappingFaces=useMemo(()=>new Set(overlaps.flatMap(item=>[item.faceA,item.faceB])),[overlaps])
  const allUVs=mesh.faces.flatMap(face=>face.uvs)
  const minU=Math.min(0,...allUVs.map(uv=>uv[0])),maxU=Math.max(1,...allUVs.map(uv=>uv[0]))
  const minV=Math.min(0,...allUVs.map(uv=>uv[1])),maxV=Math.max(1,...allUVs.map(uv=>uv[1]))
  const span=Math.max(maxU-minU,maxV-minV,1),padU=(span-(maxU-minU))/2,padV=(span-(maxV-minV))/2
  const x=(u:number)=>20+((u-minU+padU)/span)*180
  const y=(v:number)=>200-((v-minV+padV)/span)*180
  const svgPoint=(event:React.PointerEvent<SVGSVGElement>)=>{const rect=event.currentTarget.getBoundingClientRect();return {x:(event.clientX-rect.left)*220/rect.width,y:(event.clientY-rect.top)*220/rect.height}}
  const selectIsland=(face:number,additive:boolean)=>{const group=islandByFace.get(face)??[face];onSelectionChange(additive?(group.every(value=>faceIndices.includes(value))?faceIndices.filter(value=>!group.includes(value)):[...new Set([...faceIndices,...group])]):group)}
  const startIslandDrag=(event:React.PointerEvent<SVGPolygonElement>,face:number)=>{
    event.preventDefault();event.stopPropagation()
    const svg=event.currentTarget.ownerSVGElement;if(!svg)return
    const group=islandByFace.get(face)??[face]
    const nextFaces=event.shiftKey?(group.every(value=>faceIndices.includes(value))?faceIndices.filter(value=>!group.includes(value)):[...new Set([...faceIndices,...group])]):faceIndices.includes(face)?faceIndices:group
    onSelectionChange(nextFaces)
    if(!nextFaces.includes(face))return
    dragRef.current={mode:'island',startX:event.clientX,startY:event.clientY,clientX:event.clientX,clientY:event.clientY,faces:nextFaces,face,additive:event.shiftKey}
    svg.setPointerCapture(event.pointerId)
  }
  const startMarquee=(event:React.PointerEvent<SVGSVGElement>)=>{
    if((event.target as Element).closest?.('polygon'))return
    event.preventDefault()
    const point=svgPoint(event)
    dragRef.current={mode:'box',startX:point.x,startY:point.y,clientX:event.clientX,clientY:event.clientY,faces:[...faceIndices],face:null,additive:event.shiftKey}
    event.currentTarget.setPointerCapture(event.pointerId)
    setMarquee({x:point.x,y:point.y,width:0,height:0})
  }
  const movePointer=(event:React.PointerEvent<SVGSVGElement>)=>{
    const drag=dragRef.current;if(!drag)return
    if(drag.mode==='island')return
    const point=svgPoint(event)
    setMarquee({x:Math.min(drag.startX,point.x),y:Math.min(drag.startY,point.y),width:Math.abs(point.x-drag.startX),height:Math.abs(point.y-drag.startY)})
  }
  const finishPointer=(event:React.PointerEvent<SVGSVGElement>)=>{
    const drag=dragRef.current;if(!drag)return
    dragRef.current=null
    if(drag.mode==='island'){
      const dx=event.clientX-drag.startX,dy=event.clientY-drag.startY
      if(Math.hypot(dx,dy)<4)return
      const rect=event.currentTarget.getBoundingClientRect()
      if(!rect.width||!rect.height)return
      try{onCommit(transformFaceUVs(mesh,drag.faces,{offset:[dx*220/rect.width*span/180,-dy*220/rect.height*span/180]}))}
      catch(error){window.alert(error instanceof Error?error.message:'UV island move failed')}
      return
    }
    const point=svgPoint(event),left=Math.min(drag.startX,point.x),right=Math.max(drag.startX,point.x),top=Math.min(drag.startY,point.y),bottom=Math.max(drag.startY,point.y)
    const matches=mesh.faces.map((face,index)=>({index,points:face.uvs.map(([u,v])=>({x:x(u),y:y(v)}))})).filter(({points})=>{
      const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y))
      return maxX>=left&&minX<=right&&maxY>=top&&minY<=bottom
    }).map(item=>item.index)
    onSelectionChange(drag.additive?[...new Set([...drag.faces,...matches])]:matches)
    setMarquee(null)
  }
  const apply=(transform:Parameters<typeof transformFaceUVs>[2],label:string)=>{
    try{onCommit(transformFaceUVs(mesh,faceIndices,transform))}
    catch(error){window.alert(error instanceof Error?error.message:label+' failed')}
  }
  return <div className="uv-editor">
    <div className="panel-title">UV EDITOR <span>{faceIndices.length} FACES / {islandGroups.length} ISLANDS · {overlaps.length} OVERLAPS</span></div>
    <svg viewBox="0 0 220 220" role="group" aria-label="UV island editor" className="uv-preview" onPointerDown={startMarquee} onPointerMove={movePointer} onPointerUp={finishPointer} onPointerCancel={()=>{dragRef.current=null;setMarquee(null)}}>
      <rect x="20" y="20" width="180" height="180" fill="#17201a" stroke="#52624f" pointerEvents="none"/>
      <path d="M65 20V200 M110 20V200 M155 20V200 M20 65H200 M20 110H200 M20 155H200" stroke="#344238" strokeWidth="1" strokeDasharray="3 4" pointerEvents="none"/>
      {mesh.faces.map((face,index)=><polygon key={index} data-testid={'uv-island-'+index} aria-label={'UV island face '+index} role="button" tabIndex={0} points={face.uvs.map(([u,v])=>`${x(u)},${y(v)}`).join(' ')} fill={overlappingFaces.has(index)?'#ff6b6b55':faceIndices.includes(index)?'#b9f36c55':'#87968b22'} stroke={overlappingFaces.has(index)?'#ff7777':faceIndices.includes(index)?'#b9f36c':'#87968b'} strokeWidth={faceIndices.includes(index)?2.2:1.1} onPointerDown={event=>startIslandDrag(event,index)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();selectIsland(index,event.shiftKey)}}}/>)}
      {mesh.faces.flatMap((face,index)=>faceIndices.includes(index)?face.uvs.map(([u,v],corner)=><circle key={index+'-'+corner} cx={x(u)} cy={y(v)} r="3" fill="#d7f6b0" stroke="#172116" strokeWidth="1" pointerEvents="none"/>):[])}
      {marquee&&<rect data-testid="uv-selection-marquee" x={marquee.x} y={marquee.y} width={marquee.width} height={marquee.height} fill="#b9f36c22" stroke="#b9f36c" strokeDasharray="4 3" pointerEvents="none"/>}
    </svg>
    <div className="uv-editor-note">Tap selects the complete connected UV island · Shift adds/removes islands · Drag moves the island · Red outlines indicate overlapping UVs.</div>
    <div className="uv-transform-actions">
      <button onClick={()=>apply({offset:[-.05,0]},'Move')} disabled={!faceIndices.length}>← U</button>
      <button onClick={()=>apply({offset:[.05,0]},'Move')} disabled={!faceIndices.length}>U →</button>
      <button onClick={()=>apply({offset:[0,.05]},'Move')} disabled={!faceIndices.length}>V ↑</button>
      <button onClick={()=>apply({offset:[0,-.05]},'Move')} disabled={!faceIndices.length}>V ↓</button>
      <button onClick={()=>apply({rotation:-Math.PI/12},'Rotate')} disabled={!faceIndices.length}>↶ 15°</button>
      <button onClick={()=>apply({rotation:Math.PI/12},'Rotate')} disabled={!faceIndices.length}>↷ 15°</button>
      <button onClick={()=>apply({scale:.9},'Scale')} disabled={!faceIndices.length}>Scale −</button>
      <button onClick={()=>apply({scale:1.1},'Scale')} disabled={!faceIndices.length}>Scale +</button>
    </div>
  </div>
}
function CameraRig({ view, target }: { view: CameraView; target: [number,number,number] }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls?: { target: THREE.Vector3; update: () => void } }
  useEffect(() => {
    if (!controls) return
    const distance = Math.max(4, camera.position.distanceTo(controls.target))
    const offsets: Record<CameraView, THREE.Vector3> = {
      perspective: new THREE.Vector3(distance * 0.62, distance * 0.5, distance * 0.87),
      front: new THREE.Vector3(0, 0, distance),
      side: new THREE.Vector3(distance, 0, 0),
      top: new THREE.Vector3(0, distance, 0),
    }
    const focus = new THREE.Vector3(...target)
    camera.up.set(0, 1, 0)
    if (view === 'top') camera.up.set(0, 0, -1)
    camera.position.copy(focus).add(offsets[view])
    controls.target.copy(focus)
    controls.update()
  }, [camera, controls, view, target[0], target[1], target[2]])
  return null
}

function MeshObject({ item, selected, onSelect, tool, snapEnabled, snapStep, transformSpace, transformAxes, pivotMode, cursorPosition, onTransformEnd, meshEdit, onSelectFace, selectedFaces, meshSelection, selectedVertices, selectedEdges, onSelectVertex, onSelectEdge, sculptMode, sculptRadius, onSculptStroke, knifeMode, knifePreview, onKnifeStrokeComplete, cursorPlacementMode, onPlaceCursor }: { item: Item; selected: boolean; onSelect: (additive?:boolean) => void; tool: ToolMode; snapEnabled: boolean; snapStep: number; transformSpace:'world'|'local'; transformAxes:[boolean,boolean,boolean]; pivotMode:'origin'|'cursor'; cursorPosition:[number,number,number]; onTransformEnd: (transform: Pick<Item, 'position'|'rotation'|'scale'>) => void; meshEdit: boolean; onSelectFace: (face: number|null, additive: boolean) => void; selectedFaces: number[]; meshSelection: 'face'|'vertex'|'edge'; selectedVertices: number[]; selectedEdges: number[]; onSelectVertex: (vertex: number, additive: boolean) => void; onSelectEdge: (edge: number, additive: boolean) => void; sculptMode: boolean; sculptRadius: number; onSculptStroke: (centers: Vec3[]) => void; knifeMode: boolean; knifePreview: {itemId:string;faceIndex:number;points:Vec3[];faceIndices:number[]}|null; onKnifeStrokeComplete: (preview:{itemId:string;faceIndex:number;points:Vec3[];faceIndices:number[]})=>void; cursorPlacementMode:boolean; onPlaceCursor:(position:[number,number,number])=>void }) {
  const ref = useRef<THREE.Group>(null!)
  const pivotRef = useRef<THREE.Group>(null!)
  const dragStartRef = useRef<Pick<Item,'position'|'rotation'|'scale'>|null>(null)
  const dragCancelledRef = useRef(false)
  const cursorPivot = pivotMode==='cursor'
  const cursorLocalOffset=useMemo(()=>{const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(...item.rotation));return new THREE.Vector3(...item.position).sub(new THREE.Vector3(...cursorPosition)).applyQuaternion(q.invert()).toArray() as [number,number,number]},[item.position,item.rotation,cursorPosition])
  const syncTransformGroups=(transform:Pick<Item,'position'|'rotation'|'scale'>)=>{if(!pivotRef.current||!ref.current)return;const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(...transform.rotation));const offset=new THREE.Vector3(...transform.position).sub(new THREE.Vector3(...cursorPosition)).applyQuaternion(q.invert());pivotRef.current.position.set(...(cursorPivot?cursorPosition:[0,0,0] as [number,number,number]));pivotRef.current.rotation.set(...(cursorPivot?transform.rotation:[0,0,0] as [number,number,number]));pivotRef.current.scale.set(1,1,1);ref.current.position.copy(cursorPivot?offset:new THREE.Vector3(...transform.position));ref.current.rotation.set(...(cursorPivot?[0,0,0] as [number,number,number]:transform.rotation));ref.current.scale.set(...transform.scale)}
  useEffect(()=>{const cancel=(event:KeyboardEvent)=>{if(event.key!=='Escape'||!dragStartRef.current)return;dragCancelledRef.current=true;syncTransformGroups(dragStartRef.current)};window.addEventListener('keydown',cancel);return()=>window.removeEventListener('keydown',cancel)},[cursorPivot,cursorPosition,item.rotation,item.position,item.scale])
  const [referenceTexture,setReferenceTexture]=useState<THREE.Texture|null>(null)
  const [referenceAspect,setReferenceAspect]=useState(4/3)
  const [materialTextures,setMaterialTextures]=useState<MaterialTextureSet[]>([])
  const cursorPlacementConsumedRef=useRef(false)
  const sculptPointsRef=useRef<Vec3[]>([])
  const knifeDraftRef=useRef<{faceIndex:number;points:Vec3[];faceIndices:number[]}|null>(null)
  const [knifeDraft,setKnifeDraft]=useState<{faceIndex:number;points:Vec3[];faceIndices:number[]}|null>(null)
  const toLocalSculptPoint=(point:THREE.Vector3):Vec3=>{const local=ref.current?ref.current.worldToLocal(point.clone()):point;return [local.x,local.y,local.z]}
  const finishSculptStroke=()=>{const points=sculptPointsRef.current;sculptPointsRef.current=[];if(points.length)onSculptStroke(points)}
  useEffect(()=>{let alive=true;const loader=new THREE.TextureLoader();const textures=(item.materials??[]).map(slot=>{const set:MaterialTextureSet={};const entries:[keyof MaterialTextureSet,string|undefined,boolean][]=[['map',slot.mapData,true],['roughnessMap',slot.roughnessMapData,false],['metalnessMap',slot.metalnessMapData,false],['normalMap',slot.normalMapData,false],['aoMap',slot.aoMapData,false]];for(const [key,data,colorTexture] of entries){if(!data)continue;const texture=loader.load(data,()=>{if(alive)setMaterialTextures(current=>[...current])});texture.colorSpace=colorTexture?THREE.SRGBColorSpace:THREE.NoColorSpace;set[key]=texture}return set});setMaterialTextures(textures);return()=>{alive=false;textures.forEach(set=>Object.values(set).forEach(texture=>texture?.dispose()))}},[item.materials])
  useEffect(()=>{if(item.kind!=='reference'||!item.imageData){setReferenceTexture(null);return}let alive=true;new THREE.TextureLoader().load(item.imageData,texture=>{if(alive){texture.colorSpace=THREE.SRGBColorSpace;setReferenceAspect(texture.image?.width&&texture.image?.height?texture.image.width/texture.image.height:4/3);setReferenceTexture(texture)}else texture.dispose()});return()=>{alive=false}},[item.kind,item.imageData])
  const renderMeshData=useMemo(()=>{if(!item.meshData||meshEdit)return item.meshData;try{return evaluateMeshModifiers(item.meshData,item.modifiers??[])}catch{return item.meshData}},[item.meshData,item.modifiers,meshEdit])
  const editableBuffers=useMemo(()=>renderMeshData?triangulateMesh(renderMeshData):null,[renderMeshData])
  const instanceOffsets=useMemo(()=>evaluateModifierOffsets(item.modifiers??[]),[item.modifiers])
  const selectedFaceGeometry=useMemo(()=>{if(!item.meshData||selectedFaces.length===0||meshSelection!=='face')return null;const positions:number[]=[];for(const faceIndex of selectedFaces){const face=item.meshData.faces[faceIndex];if(!face)continue;for(let i=1;i<face.vertices.length-1;i++){for(const index of [0,i,i+1])positions.push(...item.meshData.vertices[face.vertices[index]])}}if(!positions.length)return null;const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.computeVertexNormals();return geometry},[item.meshData,selectedFaces,meshSelection])
  const geometry = useMemo(() => {
    if(item.meshData&&editableBuffers){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(editableBuffers.positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(editableBuffers.uvs,2));g.setAttribute('uv2',new THREE.Float32BufferAttribute(editableBuffers.uv2s,2));const slots=item.materials?.length??1;applyMaterialGroups(g,editableBuffers.faceIds,renderMeshData??item.meshData,slots);g.computeVertexNormals();return g}
    switch(item.kind) {
      case 'sphere': return ensureSecondUv(new THREE.SphereGeometry(.65,32,24))
      case 'cylinder': return ensureSecondUv(new THREE.CylinderGeometry(.55,.55,1.2,32))
      case 'cone': return ensureSecondUv(new THREE.ConeGeometry(.65,1.3,32))
      case 'torus': return ensureSecondUv(new THREE.TorusGeometry(.55,.18,16,48))
      case 'reference': return new THREE.PlaneGeometry(2,2/referenceAspect)
      case 'plane': return ensureSecondUv(new THREE.BoxGeometry(2,.04,2))
      default: return ensureSecondUv(new THREE.BoxGeometry(1,1,1))
    }
  },[item.kind,referenceAspect,renderMeshData,editableBuffers])
  useEffect(()=>()=>geometry.dispose(),[geometry])
  useEffect(()=>()=>{selectedFaceGeometry?.dispose()},[selectedFaceGeometry])
  useEffect(()=>()=>{referenceTexture?.dispose()},[referenceTexture])
  return <>
    <group ref={pivotRef} position={cursorPivot?cursorPosition:[0,0,0]} rotation={cursorPivot?item.rotation:[0,0,0]}>
    <group ref={ref} position={cursorPivot?cursorLocalOffset:item.position} rotation={cursorPivot?[0,0,0]:item.rotation} scale={item.scale} visible={item.visible}>
      {knifeMode&&knifeDraft&&<Line points={knifeDraft.points} color="#f4d35e" lineWidth={3} dashed dashSize={0.08} gapSize={0.045} depthTest={false}/>}
      {knifePreview?.itemId===item.id&&<Line points={knifePreview.points} color="#b8f36b" lineWidth={3} depthTest={false}/>}
      {selectedFaceGeometry&&<mesh geometry={selectedFaceGeometry} renderOrder={2} raycast={()=>null}><meshBasicMaterial color="#b8f36b" transparent opacity={.3} side={THREE.DoubleSide} depthWrite={false} polygonOffset polygonOffsetFactor={-2}/></mesh>}
      <mesh geometry={geometry} onPointerDown={e=>{if(cursorPlacementMode){e.stopPropagation();cursorPlacementConsumedRef.current=true;onPlaceCursor([e.point.x,e.point.y,e.point.z]);return}if(knifeMode&&meshEdit&&meshSelection==='face'&&item.meshData&&editableBuffers&&e.faceIndex!==undefined&&e.faceIndex!==null){const faceIndex=faceIdForTriangle(editableBuffers.faceIds,e.faceIndex);if(typeof faceIndex==='number'){e.stopPropagation();const point=toLocalSculptPoint(e.point),draft={faceIndex,points:[point],faceIndices:[faceIndex]};knifeDraftRef.current=draft;setKnifeDraft(draft);(e.target as unknown as {setPointerCapture?:(pointerId:number)=>void}|null)?.setPointerCapture?.(e.pointerId);return}}if(!sculptMode||!meshEdit||meshSelection!=='vertex'||!item.meshData)return;e.stopPropagation();sculptPointsRef.current=[toLocalSculptPoint(e.point)];(e.target as unknown as { setPointerCapture?: (pointerId: number) => void } | null)?.setPointerCapture?.(e.pointerId)}} onPointerMove={e=>{if(knifeDraftRef.current&&knifeMode&&editableBuffers&&e.faceIndex!==undefined&&e.faceIndex!==null){e.stopPropagation();const point=toLocalSculptPoint(e.point),points=knifeDraftRef.current.points,last=points[points.length-1];if(Math.hypot(point[0]-last[0],point[1]-last[1],point[2]-last[2])>=0.025&&points.length<128){const faceIndex=faceIdForTriangle(editableBuffers.faceIds,e.faceIndex);if(typeof faceIndex!=='number')return;const next={...knifeDraftRef.current,points:[...points,point],faceIndices:[...knifeDraftRef.current.faceIndices,faceIndex]};knifeDraftRef.current=next;setKnifeDraft(next)}return}if(!sculptPointsRef.current.length||!sculptMode)return;const point=toLocalSculptPoint(e.point),last=sculptPointsRef.current[sculptPointsRef.current.length-1];if(Math.hypot(point[0]-last[0],point[1]-last[1],point[2]-last[2])>=Math.max(sculptRadius*0.08,0.01)&&sculptPointsRef.current.length<128)sculptPointsRef.current.push(point)}} onPointerUp={e=>{if(knifeDraftRef.current&&knifeMode&&editableBuffers){e.stopPropagation();const draft=knifeDraftRef.current;knifeDraftRef.current=null;setKnifeDraft(null);const faceIndex=e.faceIndex===undefined||e.faceIndex===null?null:faceIdForTriangle(editableBuffers.faceIds,e.faceIndex);if(typeof faceIndex==='number'){const end=toLocalSculptPoint(e.point),last=draft.points[draft.points.length-1],points=Math.hypot(end[0]-last[0],end[1]-last[1],end[2]-last[2])>1e-5&&draft.points.length<128?[...draft.points,end]:draft.points;if(points.length>=2&&Math.hypot(end[0]-draft.points[0][0],end[1]-draft.points[0][1],end[2]-draft.points[0][2])>1e-5)onKnifeStrokeComplete({itemId:item.id,faceIndex:draft.faceIndex,points,faceIndices:[...draft.faceIndices,...(points.length>draft.points.length?[faceIndex]:[])]});}return}if(!sculptPointsRef.current.length)return;e.stopPropagation();const point=toLocalSculptPoint(e.point),last=sculptPointsRef.current[sculptPointsRef.current.length-1];if(Math.hypot(point[0]-last[0],point[1]-last[1],point[2]-last[2])>1e-5&&sculptPointsRef.current.length<128)sculptPointsRef.current.push(point);finishSculptStroke()}} onPointerCancel={()=>{sculptPointsRef.current=[];knifeDraftRef.current=null;setKnifeDraft(null)}} onClick={e=>{if(cursorPlacementConsumedRef.current){cursorPlacementConsumedRef.current=false;e.stopPropagation();return}if(cursorPlacementMode){e.stopPropagation();onPlaceCursor([e.point.x,e.point.y,e.point.z]);return}e.stopPropagation();if(knifeMode)return;if(sculptMode&&meshEdit&&meshSelection==='vertex')return;onSelect(e.shiftKey);if(meshEdit&&meshSelection==='face'&&editableBuffers&&e.faceIndex!==undefined&&e.faceIndex!==null)onSelectFace(faceIdForTriangle(editableBuffers.faceIds,e.faceIndex),e.shiftKey||selectedFaces.length>0);else onSelectFace(null,false)}} castShadow receiveShadow>
        {item.kind==='reference'?<meshBasicMaterial map={referenceTexture||undefined} color={referenceTexture?'#ffffff':item.color} side={THREE.DoubleSide} toneMapped={false}/>: (item.materials?.length?item.materials:[{name:'Material 1',color:item.color,roughness:item.roughness??.62,metalness:item.metalness??.12}]).map((slot,index)=><meshStandardMaterial key={index} attach={`material-${index}`} color={slot.color} roughness={slot.roughness} metalness={slot.metalness} map={materialTextures[index]?.map} roughnessMap={materialTextures[index]?.roughnessMap} metalnessMap={materialTextures[index]?.metalnessMap} normalMap={materialTextures[index]?.normalMap} aoMap={materialTextures[index]?.aoMap}/>) }
        {selected && !meshEdit && (item.kind==='reference'?<mesh scale={1.01} raycast={()=>null}><planeGeometry args={[2,2/referenceAspect]}/><meshBasicMaterial color="#b8f36b" wireframe transparent opacity={.55}/></mesh>:<mesh scale={1.035} raycast={()=>null}><boxGeometry args={[1,1,1]}/><meshBasicMaterial color="#b8f36b" wireframe transparent opacity={.35}/></mesh>)}
      </mesh>
      {instanceOffsets.slice(1).map((offset,index)=><mesh key={'array-instance-'+index} geometry={geometry} position={offset} castShadow receiveShadow onClick={e=>{e.stopPropagation();onSelect();onSelectFace(null,false)}}>
        {item.kind==='reference'?<meshBasicMaterial map={referenceTexture||undefined} color={referenceTexture?'#ffffff':item.color} side={THREE.DoubleSide} toneMapped={false}/>: (item.materials?.length?item.materials:[{name:'Material 1',color:item.color,roughness:item.roughness??.62,metalness:item.metalness??.12}]).map((slot,index)=><meshStandardMaterial key={index} attach={`material-${index}`} color={slot.color} roughness={slot.roughness} metalness={slot.metalness} map={materialTextures[index]?.map} roughnessMap={materialTextures[index]?.roughnessMap} metalnessMap={materialTextures[index]?.metalnessMap} normalMap={materialTextures[index]?.normalMap} aoMap={materialTextures[index]?.aoMap}/>) }
        {selected&&!meshEdit&&<mesh scale={1.035} raycast={()=>null}><boxGeometry args={[1,1,1]}/><meshBasicMaterial color="#b8f36b" wireframe transparent opacity={.35}/></mesh>}
      </mesh>)}
      {meshEdit&&item.meshData&&meshSelection==='vertex'&&item.meshData.vertices.map((vertex,index)=><mesh key={"vertex-"+index} position={vertex} onClick={e=>{e.stopPropagation();onSelect();onSelectVertex(index,e.shiftKey||selectedVertices.length>0)}} renderOrder={3}><sphereGeometry args={[selectedVertices.includes(index)?0.065:0.045,10,8]}/><meshBasicMaterial color={selectedVertices.includes(index)?'#b8f36b':'#d8e5d8'} depthTest={false}/></mesh>)}
      {meshEdit&&item.meshData&&meshSelection==='edge'&&item.meshData.edges.map((edge,index)=><Line key={"edge-"+index} points={[item.meshData!.vertices[edge[0]],item.meshData!.vertices[edge[1]]]} color={selectedEdges.includes(index)?'#b8f36b':item.meshData!.seams?.some(seam=>(seam[0]===edge[0]&&seam[1]===edge[1])||(seam[0]===edge[1]&&seam[1]===edge[0]))?'#e3a45b':'#a9b8ad'} lineWidth={selectedEdges.includes(index)?8:item.meshData!.seams?.some(seam=>(seam[0]===edge[0]&&seam[1]===edge[1])||(seam[0]===edge[1]&&seam[1]===edge[0]))?6:4} onClick={e=>{e.stopPropagation();onSelect();onSelectEdge(index,e.shiftKey||selectedEdges.length>0)}} />)}
    </group>
    </group>
    {selected && tool !== 'select' && !meshEdit && <TransformControls object={(cursorPivot?pivotRef:ref) as unknown as MutableRefObject<THREE.Object3D>} mode={tool} space={transformSpace} showX={transformAxes[0]} showY={transformAxes[1]} showZ={transformAxes[2]} translationSnap={snapEnabled?snapStep:null} rotationSnap={snapEnabled?THREE.MathUtils.degToRad(snapStep):null} scaleSnap={snapEnabled?snapStep:null} onMouseDown={()=>{dragCancelledRef.current=false;dragStartRef.current={position:[...item.position],rotation:[...item.rotation],scale:[...item.scale]}}} onMouseUp={()=>{const snapshot=dragStartRef.current;if(!snapshot)return;if(!shouldCommitTransformDrag(dragCancelledRef.current)){syncTransformGroups(snapshot);dragStartRef.current=null;dragCancelledRef.current=false;return}if(!ref.current||!pivotRef.current){dragStartRef.current=null;return}if(cursorPivot){pivotRef.current.updateMatrixWorld(true);ref.current.updateMatrixWorld(true);const position=new THREE.Vector3(),quaternion=new THREE.Quaternion(),scale=new THREE.Vector3();ref.current.matrixWorld.decompose(position,quaternion,scale);const rotation=new THREE.Euler().setFromQuaternion(quaternion,'XYZ');onTransformEnd({position:position.toArray() as [number,number,number],rotation:[rotation.x,rotation.y,rotation.z],scale:scale.toArray() as [number,number,number]})}else onTransformEnd({position:ref.current.position.toArray() as [number,number,number],rotation:[ref.current.rotation.x,ref.current.rotation.y,ref.current.rotation.z],scale:ref.current.scale.toArray() as [number,number,number]});dragStartRef.current=null}} />}
  </>
}
function NumericTransformDraft({ item, onApply, pivotMode, setPivotMode, cursorPosition, setCursorPosition }: { item: Item; onApply: (transform: Pick<Item,'position'|'rotation'|'scale'>) => void; pivotMode:'origin'|'cursor'; setPivotMode:(mode:'origin'|'cursor')=>void; cursorPosition:[number,number,number]; setCursorPosition:(position:[number,number,number])=>void }) {
  type Draft = { position: string[]; rotation: string[]; scale: string[] }
  const createDraft = (): Draft => ({position:item.position.map(String),rotation:item.rotation.map(value=>String(Number(THREE.MathUtils.radToDeg(value).toFixed(2)))),scale:item.scale.map(String)})
  const sourceKey=item.id+'|'+[...item.position,...item.rotation,...item.scale].join('|')
  const [draft,setDraft]=useState<Draft>(createDraft)
  useEffect(()=>{setDraft(createDraft())},[sourceKey])
  const parsed={position:draft.position.map(Number),rotation:draft.rotation.map(Number),scale:draft.scale.map(Number)}
  const valid=(['position','rotation','scale'] as const).every(key=>draft[key].every((value,index)=>value.trim()!==''&&Number.isFinite(parsed[key][index])&&Math.abs(parsed[key][index])<=100000&&(key!=='scale'||Math.abs(parsed[key][index])>=0.001)))
  const baseline=createDraft()
  const dirty=(['position','rotation','scale'] as const).some(key=>draft[key].some((value,index)=>value!==baseline[key][index]))
  const positionDirty=draft.position.some((value,index)=>value!==baseline.position[index])
  const rotationDirty=draft.rotation.some((value,index)=>value!==baseline.rotation[index])
  const scaleDirty=draft.scale.some((value,index)=>value!==baseline.scale[index])
  const change=(key:keyof Draft,index:number,value:string)=>setDraft(current=>({...current,[key]:current[key].map((entry,i)=>i===index?value:entry)}))
  const cancel=()=>setDraft(createDraft())
  const apply=()=>{
    if(!valid||!dirty)return
    let position=parsed.position as [number,number,number]
    if(pivotMode==='cursor'&&!positionDirty&&(rotationDirty||scaleDirty)){
      const originalRotation=new THREE.Euler(...item.rotation)
      const desiredRotation=new THREE.Euler(...parsed.rotation.map(value=>THREE.MathUtils.degToRad(value)) as [number,number,number])
      const delta=new THREE.Quaternion().setFromEuler(desiredRotation).multiply(new THREE.Quaternion().setFromEuler(originalRotation).invert())
      const ratio=parsed.scale.map((value,index)=>value/item.scale[index])
      position=new THREE.Vector3(item.position[0]-cursorPosition[0],item.position[1]-cursorPosition[1],item.position[2]-cursorPosition[2]).multiply(new THREE.Vector3(...ratio)).applyQuaternion(delta).add(new THREE.Vector3(...cursorPosition)).toArray().map(value=>Math.abs(value)<1e-10?0:value) as [number,number,number]
    }
    onApply({position,rotation:parsed.rotation.map(value=>THREE.MathUtils.degToRad(value)) as [number,number,number],scale:parsed.scale as [number,number,number]})
  }
  return <section className="transform-draft-editor" aria-label="Numeric transform editor">
    <div className="pivot-controls">
      <label>TRANSFORM PIVOT<select aria-label="Transform pivot" value={pivotMode} onChange={event=>setPivotMode(event.target.value as 'origin'|'cursor')}><option value="origin">Object origin</option><option value="cursor">3D cursor</option></select></label>
      {pivotMode==='cursor'&&<div className="cursor-fields" aria-label="3D cursor position">{cursorPosition.map((value,index)=><label key={index}><span>{'XYZ'[index]}</span><input type="number" aria-label={'3D cursor '+'XYZ'[index]} value={value} step="0.1" onChange={event=>setCursorPosition(cursorPosition.map((entry,i)=>i===index?(Number.isFinite(Number(event.target.value))?Number(event.target.value):entry):entry) as [number,number,number])}/></label>)}</div>}
      <small>{pivotMode==='cursor'?'Rotation and scale orbit the selected object around the visible 3D cursor.':'With one selected object, its origin is the active pivot.'}</small>
    </div>
    {(['position','rotation','scale'] as const).map(key=><div className="axis-group" key={key}><label>{key.toUpperCase()}{key==='rotation'?' · DEGREES':''}</label><div className="axis-fields">{draft[key].map((value,index)=><label key={index}><span>{'XYZ'[index]}</span><input aria-label={key+' '+'XYZ'[index]} type="number" step={key==='rotation'?1:0.1} value={value} onChange={event=>change(key,index,event.target.value)}/></label>)}</div></div>)}
    <div className="transform-draft-actions"><button type="button" className="transform-apply" onClick={apply} disabled={!valid||!dirty}>Apply numeric transform</button><button type="button" className="transform-cancel" onClick={cancel} disabled={!dirty}>Cancel edits</button></div>
    {!valid&&<small className="transform-validation" role="alert">Enter finite values within ±100,000. Scale magnitude must be at least 0.001.</small>}
    <small className="transform-draft-hint">Values stay as a draft until applied. Apply creates one undo step.</small>
  </section>
}
function estimateItemTriangles(item:Item):number {
  let base=0
  if(item.meshData){base=item.meshData.faces.reduce((sum,face)=>sum+Math.max(0,face.vertices.length-2),0)}
  else base=({box:12,sphere:1536,cylinder:128,cone:64,torus:1536,plane:12,reference:2} as Record<string,number>)[item.kind]??12
  return base*Math.max(1,evaluateModifierOffsets(item.modifiers??[]).length)
}
type SceneAnalysis = { objects:number; visible:number; hidden:number; estimatedTriangles:number; warnings:string[] }
type ObjectComplexity = { id:string; name:string; triangles:number; modifiers:number; kind:string }
type OptimizationPlan = { id:string; reduction:number }
type OptimizationReport = { id:string; name:string; verticesBefore:number; verticesAfter:number; facesBefore:number; facesAfter:number; trianglesBefore:number; trianglesAfter:number; reductionPercent:number; elapsedMs:number }
type PerformanceStats = { fps:number; calls:number; triangles:number; geometries:number; textures:number }
type ViewportQuality = 'performance'|'balanced'|'quality'
function FPSMeter({ onUpdate }: { onUpdate: (stats:PerformanceStats)=>void }) {
  const frames=useRef(0)
  const elapsed=useRef(0)
  const { gl }=useThree()
  useFrame((_,delta)=>{
    frames.current+=1
    elapsed.current+=delta
    if(elapsed.current>=0.5){
      onUpdate({fps:Math.round(frames.current/elapsed.current),calls:gl.info.render.calls,triangles:gl.info.render.triangles,geometries:gl.info.memory.geometries,textures:gl.info.memory.textures})
      frames.current=0
      elapsed.current=0
    }
  })
  return null
}
function Scene({ items, selected, setSelected, tool, snapEnabled, snapStep, transformSpace, transformAxes, pivotMode, cursorPosition, onTransformEnd, meshEdit, selectedFaces, setSelectedFace, meshSelection, selectedVertices, selectedEdges, setSelectedVertex, setSelectedEdge, cameraView, cameraTarget, onFpsUpdate, quality, sculptMode, sculptRadius, onSculptStroke, knifeMode, knifePreview, onKnifeStrokeComplete, cursorPlacementMode, onPlaceCursor }: {
  items:Item[]; selected:string|null; setSelected:(id:string|null, additive?:boolean)=>void; tool:ToolMode; snapEnabled:boolean; snapStep:number; transformSpace:'world'|'local'; transformAxes:[boolean,boolean,boolean]; pivotMode:'origin'|'cursor'; cursorPosition:[number,number,number]; onTransformEnd:(id:string, transform:Pick<Item,'position'|'rotation'|'scale'>)=>void; meshEdit:boolean; selectedFaces:number[]; setSelectedFace:(face:number|null, additive:boolean)=>void; meshSelection:'face'|'vertex'|'edge'; selectedVertices:number[]; selectedEdges:number[]; setSelectedVertex:(vertex:number, additive:boolean)=>void; setSelectedEdge:(edge:number, additive:boolean)=>void; cameraView:CameraView; cameraTarget:[number,number,number]; onFpsUpdate:(stats:PerformanceStats)=>void; quality:ViewportQuality; sculptMode:boolean; sculptRadius:number; onSculptStroke:(id:string,centers:Vec3[])=>void; knifeMode:boolean; knifePreview:{itemId:string;faceIndex:number;points:Vec3[];faceIndices:number[]}|null; onKnifeStrokeComplete:(preview:{itemId:string;faceIndex:number;points:Vec3[];faceIndices:number[]})=>void; cursorPlacementMode:boolean; onPlaceCursor:(position:[number,number,number])=>void }) {
  const groundPlacementConsumedRef = useRef(false)
  const pixelRatio: [number,number] = quality==='performance'?[0.7,0.9]:quality==='quality'?[1.4,1.75]:[1,1.3]
  return <Canvas shadows={quality!=='performance'} camera={{position:[5,4,7],fov:45}} dpr={pixelRatio} gl={{antialias:true, powerPreference:'high-performance'}} onPointerMissed={()=>setSelected(null)}>
    <FPSMeter onUpdate={onFpsUpdate}/>
    <color attach="background" args={['#171c19']} />
    <ambientLight intensity={.65}/><directionalLight position={[5,8,4]} intensity={2.1} castShadow shadow-mapSize={[1024,1024]}/>
    <hemisphereLight args={['#dce8dc','#39443b',0.55]}/>
    <Grid infiniteGrid cellSize={1} sectionSize={5} cellColor="#303a33" sectionColor="#536052" fadeDistance={35} position={[0,-.025,0]}/>
    <mesh rotation={[-Math.PI/2,0,0]} position={[0,-.055,0]} onPointerDown={event=>{if(!cursorPlacementMode)return;event.stopPropagation();groundPlacementConsumedRef.current=true;onPlaceCursor([event.point.x,event.point.y,event.point.z])}} onClick={event=>{if(groundPlacementConsumedRef.current){groundPlacementConsumedRef.current=false;event.stopPropagation()}}} onPointerCancel={()=>{groundPlacementConsumedRef.current=false}}>
      <planeGeometry args={[200,200]}/><meshBasicMaterial transparent opacity={0} side={THREE.DoubleSide} depthWrite={false}/>
    </mesh>
    <group position={cursorPosition}><mesh raycast={()=>null}><sphereGeometry args={[0.035,12,8]}/><meshBasicMaterial color="#e65d5d"/></mesh><Line points={[[-0.18,0,0],[0.18,0,0]]} color="#e65d5d" lineWidth={1.5} raycast={()=>null}/><Line points={[[0,-0.18,0],[0,0.18,0]]} color="#e65d5d" lineWidth={1.5} raycast={()=>null}/><Line points={[[0,0,-0.18],[0,0,0.18]]} color="#e65d5d" lineWidth={1.5} raycast={()=>null}/></group>
    {items.filter(item=>item.visible).map(item=><MeshObject key={item.id} item={item} selected={item.id===selected} onSelect={additive=>setSelected(item.id,additive)} tool={tool} snapEnabled={snapEnabled} snapStep={snapStep} transformSpace={transformSpace} transformAxes={transformAxes} pivotMode={pivotMode} cursorPosition={cursorPosition} onTransformEnd={transform=>onTransformEnd(item.id,transform)} meshEdit={meshEdit&&item.id===selected} selectedFaces={meshEdit&&item.id===selected?selectedFaces:[]} onSelectFace={setSelectedFace} meshSelection={meshSelection} selectedVertices={selectedVertices} selectedEdges={selectedEdges} onSelectVertex={setSelectedVertex} onSelectEdge={setSelectedEdge} sculptMode={sculptMode} sculptRadius={sculptRadius} onSculptStroke={centers=>onSculptStroke(item.id,centers)} knifeMode={knifeMode&&meshEdit&&item.id===selected} knifePreview={knifePreview} onKnifeStrokeComplete={onKnifeStrokeComplete} cursorPlacementMode={cursorPlacementMode} onPlaceCursor={onPlaceCursor}/>)}
    <OrbitControls makeDefault enabled={!sculptMode&&!knifeMode&&!cursorPlacementMode} minDistance={2} maxDistance={35} enableDamping dampingFactor={.08}/><CameraRig view={cameraView} target={cameraTarget}/>
  </Canvas>
}
export default function App() {
  const [items,setItems]=useState<Item[]>(()=>{try{return (JSON.parse(localStorage.getItem('riw3d-scene')||'null')||initial).map((item:Item)=>({...item,collection:item.collection||'Scene'}))}catch{return initial}})
  const [selected,setSelected]=useState<string|null>(items[0]?.id||null)
  const [selectedIds,setSelectedIds]=useState<string[]>(items[0]?.id?[items[0].id]:[])
  const [multiPivotMode,setMultiPivotMode]=useState<'median'|'individual'>('median')
  const [multiRotation,setMultiRotation]=useState<[number,number,number]>([0,0,0])
  const [multiScale,setMultiScale]=useState(1)
  const [tool,setTool]=useState<ToolMode>('select')
  const [snapEnabled,setSnapEnabled]=useState(false)
  const [snapStep,setSnapStep]=useState(0.25)
  const [geometrySnapTarget,setGeometrySnapTarget]=useState<'vertex'|'edge'|'face'>('vertex')
  const [transformSpace,setTransformSpace]=useState<'world'|'local'>('world')
  const [transformAxes,setTransformAxes]=useState<[boolean,boolean,boolean]>([true,true,true])
  const [pivotMode,setPivotMode]=useState<'origin'|'cursor'>('origin')
  const [cursorPosition,setCursorPosition]=useState<[number,number,number]>([0,0,0])
  const [cursorPlacementMode,setCursorPlacementMode]=useState(false)
  const [duplicateCount,setDuplicateCount]=useState(1)
  const [duplicateOffset,setDuplicateOffset]=useState(1)
  const [duplicateOffsetY,setDuplicateOffsetY]=useState(0)
  const [duplicateOffsetZ,setDuplicateOffsetZ]=useState(0)
  const [meshEdit,setMeshEdit]=useState(false)
  const [selectedFaces,setSelectedFaces]=useState<number[]>([])
  const [meshSelection,setMeshSelection]=useState<'face'|'vertex'|'edge'>('face')
  const [selectedVertices,setSelectedVertices]=useState<number[]>([])
  const [selectedEdges,setSelectedEdges]=useState<number[]>([])
  const [proportionalEditing,setProportionalEditing]=useState(false)
  const [proportionalRadius,setProportionalRadius]=useState(1.5)
  const [uvMargin,setUvMargin]=useState(0.025)
  const [sculptMode,setSculptMode]=useState(false)
  const [sculptBrush,setSculptBrush]=useState<SculptBrush>('draw')
  const [sculptRadius,setSculptRadius]=useState(1.25)
  const [sculptStrength,setSculptStrength]=useState(0.5)
  const [vertexSlideAmount,setVertexSlideAmount]=useState(0.1)
  const [edgeSlideAmount,setEdgeSlideAmount]=useState(0.1)
  const [bisectAxis,setBisectAxis]=useState<0|1|2>(0)
  const [bisectOffset,setBisectOffset]=useState(0)
  const [knifeMode,setKnifeMode]=useState(false)
  const [knifePreview,setKnifePreview]=useState<{itemId:string;faceIndex:number;points:Vec3[];faceIndices:number[]}|null>(null)
  const [selectedMaterialSlot,setSelectedMaterialSlot]=useState(0)
  const [panel,setPanel]=useState<'scene'|'properties'>('properties')
  const [mobileTab,setMobileTab]=useState<'scene'|'create'|'settings'>('create')
  const [cameraView,setCameraView]=useState<CameraView>('perspective')
  const [cameraTarget,setCameraTarget]=useState<[number,number,number]>([0,0,0])
  const [referenceView,setReferenceView]=useState<ReferenceView>('front')
  const [newCollectionName,setNewCollectionName]=useState('')
  const [showCreate,setShowCreate]=useState(false)
  const [showQuickGuide,setShowQuickGuide]=useState(true)
  const [saved,setSaved]=useState(true)
  const [storageReady,setStorageReady]=useState(false)
  const [storageMode,setStorageMode]=useState<'indexeddb'|'legacy'>('indexeddb')
  const projectCreatedAt=useRef(new Date().toISOString())
  const initialItemsRef=useRef(items)
  const hasUserEditedRef=useRef(false)
  const lastRecoveryAt=useRef(0)
  const [toast,setToast]=useState('')
  const [performance,setPerformance]=useState<PerformanceStats>({fps:0,calls:0,triangles:0,geometries:0,textures:0})
  const [showPerformance,setShowPerformance]=useState(false)
  const [viewportQuality,setViewportQuality]=useState<ViewportQuality>('balanced')
  const [optimizationPlan,setOptimizationPlan]=useState<OptimizationPlan|null>(null)
  const [optimizationReport,setOptimizationReport]=useState<OptimizationReport|null>(null)
  const sceneAnalysis=useMemo<SceneAnalysis>(()=> {
    const visible=items.filter(item=>item.visible)
    const hidden=items.length-visible.length
    const estimatedTriangles=visible.reduce((sum,item)=>sum+estimateItemTriangles(item),0)
    const warnings:string[]=[]
    if(items.length>100)warnings.push('Large object count: consider hiding or grouping unused objects.')
    if(estimatedTriangles>100000)warnings.push('High estimated triangle count: use the Performance quality preset.')
    if(hidden>25)warnings.push('Many hidden objects: consider removing objects you no longer need.')
    return {objects:items.length,visible:visible.length,hidden,estimatedTriangles,warnings}
  },[items])
  const heaviestObjects=useMemo<ObjectComplexity[]>(()=>items.filter(item=>item.visible).map(item=>({id:item.id,name:item.name,triangles:estimateItemTriangles(item),modifiers:(item.modifiers??[]).filter(modifier=>modifier.enabled).length,kind:item.kind})).sort((a,b)=>b.triangles-a.triangles||a.name.localeCompare(b.name)).slice(0,5),[items])
  const [history,setHistory]=useState<Item[][]>([items])
  const [historyIndex,setHistoryIndex]=useState(0)
  const [renaming,setRenaming]=useState(false)
  const [renamingObject,setRenamingObject]=useState(false)
  const [projectName,setProjectName]=useState('Untitled project')
  const fileInput=useRef<HTMLInputElement>(null)
  const referenceInput=useRef<HTMLInputElement>(null)
  const modelInput=useRef<HTMLInputElement>(null)
  const materialTextureInput=useRef<HTMLInputElement>(null)
  const active=items.find(x=>x.id===selected)
  const mcpConnected=useRiwMcpBridge({items,selected,performance})
  const collectionNames=[...new Set(items.map(item=>item.collection||'Scene'))]
  const materialControls=<div className="material-controls"><label><span>Roughness</span><b>{Math.round((active?.roughness??.62)*100)}%</b><input type="range" min="0" max="1" step="0.01" value={active?.roughness??.62} disabled={!active||active.kind==='reference'} onChange={e=>update('roughness',Number(e.target.value))}/></label><label><span>Metalness</span><b>{Math.round((active?.metalness??.12)*100)}%</b><input type="range" min="0" max="1" step="0.01" value={active?.metalness??.12} disabled={!active||active.kind==='reference'} onChange={e=>update('metalness',Number(e.target.value))}/></label><div className="material-presets"><button onClick={()=>{applyScene(items.map(x=>x.id===active?.id?{...x,roughness:.9,metalness:0}:x))}} disabled={!active||active.kind==='reference'}>Matte</button><button onClick={()=>{applyScene(items.map(x=>x.id===active?.id?{...x,roughness:.28,metalness:.82}:x))}} disabled={!active||active.kind==='reference'}>Metal</button><button onClick={()=>{applyScene(items.map(x=>x.id===active?.id?{...x,roughness:.72,metalness:0}:x))}} disabled={!active||active.kind==='reference'}>Plastic</button><button onClick={()=>{applyScene(items.map(x=>x.id===active?.id?{...x,roughness:.95,metalness:0}:x))}} disabled={!active||active.kind==='reference'}>Rubber</button></div></div>
  useEffect(()=>{setMeshEdit(false);setSelectedFaces([]);setSelectedVertices([]);setSelectedEdges([]);setMeshSelection('face');setSelectedMaterialSlot(0);setSculptMode(false);setKnifeMode(false);setKnifePreview(null)},[selected])
  useEffect(()=>{if(selected&&!selectedIds.includes(selected))setSelectedIds([selected])},[selected])
  const confirmKnifeCut=()=>{if(!knifePreview)return;const target=items.find(item=>item.id===knifePreview.itemId);if(!target?.meshData){notify('Knife target mesh is no longer available');setKnifePreview(null);return}try{const points=knifePreview.points,straight=points.every(point=>{const a=points[0],b=points[points.length-1],d:[number,number,number]=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],p:[number,number,number]=[point[0]-a[0],point[1]-a[1],point[2]-a[2]],cross:[number,number,number]=[d[1]*p[2]-d[2]*p[1],d[2]*p[0]-d[0]*p[2],d[0]*p[1]-d[1]*p[0]];return Math.hypot(...cross)<=Math.max(1,Math.hypot(...d))*1e-5});const crossesFaces=knifePreview.faceIndices.some(faceIndex=>faceIndex!==knifePreview.faceIndices[0]);const meshData=crossesFaces?knifeCutSurfacePolyline(target.meshData,points.map((point,index)=>({point,faceIndex:knifePreview.faceIndices[index]??knifePreview.faceIndex}))):points.length>=3&&!straight?knifeCutFacePolyline(target.meshData,knifePreview.faceIndex,points):straight?knifeCutCoplanarPatch(target.meshData,knifePreview.faceIndex,points[0],points[points.length-1]):knifeCutCoplanarPatchPolyline(target.meshData,knifePreview.faceIndex,points);applyScene(items.map(item=>item.id===target.id?{...item,meshData}:item));setSelectedFaces([]);setSelectedVertices([]);setSelectedEdges([]);setKnifePreview(null);notify('Knife cut confirmed · connected faces split · one undo step')}catch(error){notify(error instanceof Error?error.message:'Knife cut failed · preview retained')}}
  const meshTools=<div className="mesh-tools"><button disabled={!active||active.kind==='reference'} className={meshEdit?'active':''} onClick={()=>meshEdit?setMeshEdit(false):startMeshEdit()}>{meshEdit?'Exit mesh edit':'Edit mesh'}</button>{meshEdit&&<><div className="mesh-selection-modes"><button className={meshSelection==='vertex'?'active':''} onClick={()=>{setMeshSelection('vertex');setSelectedFaces([]);setSelectedEdges([])}}>Vertex</button><button className={meshSelection==='edge'?'active':''} onClick={()=>{setMeshSelection('edge');setSelectedFaces([]);setSelectedVertices([])}}>Edge</button><button className={meshSelection==='face'?'active':''} onClick={()=>{setMeshSelection('face');setSelectedVertices([]);setSelectedEdges([])}}>Face</button></div><div className="mesh-selection-actions"><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;const count=meshSelection==='vertex'?active.meshData.vertices.length:meshSelection==='edge'?active.meshData.edges.length:active.meshData.faces.length;const all=Array.from({length:count},(_,index)=>index);if(meshSelection==='vertex')setSelectedVertices(all);else if(meshSelection==='edge')setSelectedEdges(all);else setSelectedFaces(all);notify('Selected all '+meshSelection+' elements')}}>Select all</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;const count=meshSelection==='vertex'?active.meshData.vertices.length:meshSelection==='edge'?active.meshData.edges.length:active.meshData.faces.length;const current=meshSelection==='vertex'?selectedVertices:meshSelection==='edge'?selectedEdges:selectedFaces;const inverted=Array.from({length:count},(_,index)=>index).filter(index=>!current.includes(index));if(meshSelection==='vertex')setSelectedVertices(inverted);else if(meshSelection==='edge')setSelectedEdges(inverted);else setSelectedFaces(inverted);notify('Selection inverted · '+inverted.length+' elements')}}>Invert selection</button><button onClick={()=>{if(meshSelection==='vertex')setSelectedVertices([]);else if(meshSelection==='edge')setSelectedEdges([]);else setSelectedFaces([]);notify('Selection cleared')}}>Clear selection</button></div><section className="sculpt-controls" aria-label="Bisect plane controls"><strong>BISECT MESH</strong><label>Plane axis<select aria-label="Bisect plane axis" value={bisectAxis} onChange={event=>setBisectAxis(Number(event.target.value) as 0|1|2)}><option value={0}>X axis</option><option value={1}>Y axis</option><option value={2}>Z axis</option></select></label><label>Plane offset · {bisectOffset.toFixed(2)}<input aria-label="Bisect plane offset" type="range" min="-1" max="1" step="0.05" value={bisectOffset} onChange={event=>setBisectOffset(Number(event.target.value))}/></label><button type="button" disabled={!active?.meshData} onClick={()=>{if(!active?.meshData||!active)return;try{const meshData=bisectMesh(active.meshData,bisectAxis,bisectOffset);applyScene(items.map(item=>item.id===active.id?{...item,meshData}:item));setSelectedFaces([]);setSelectedVertices([]);setSelectedEdges([]);notify('Bisect complete · both sides retained and cut capped')}catch(error){notify(error instanceof Error?error.message:'Bisect failed')}}}>Bisect and fill cut</button><small>Keeps both halves and caps one simple closed intersection loop. Move the plane away from existing vertices.</small></section><section className="sculpt-controls knife-controls" aria-label="Knife tool"><strong>KNIFE TOOL</strong><button type="button" className={knifeMode?'active':''} disabled={!meshEdit||meshSelection!=='face'||!active?.meshData} onClick={()=>{setKnifePreview(null);setKnifeMode(value=>!value);notify(knifeMode?'Knife tool disabled':'Knife tool active · drag across connected faces')}}>{knifeMode?'Exit Knife mode':'Start Knife stroke'}</button><div className="knife-actions"><button type="button" disabled={!knifePreview||knifePreview.itemId!==active?.id} onClick={confirmKnifeCut}>Confirm cut</button><button type="button" disabled={!knifeMode&&!knifePreview} onClick={()=>{setKnifePreview(null);setKnifeMode(false);notify('Knife stroke cancelled · mesh unchanged')}}>Cancel</button></div><small>Drag a straight stroke across connected coplanar convex faces, or draw a sampled multi-segment path inside one convex face. Yellow previews the live path; green indicates a pending cut. Confirm applies one undoable geometry change. Sampled paths can cross connected planar convex faces, including folded surfaces. Non-planar faces, concave geometry, corner hits and ambiguous transitions are rejected.</small></section>{meshSelection==='face'?<><span>{selectedFaces.length===0?'Tap faces to select · Tap again to remove':'Faces selected: '+selectedFaces.length}</span><section className="face-material-slots" aria-label="Face material slots"><div className="face-material-head"><b>MATERIAL SLOTS</b><button type="button" disabled={!active?.meshData||!active||((active.materials?.length??1)>=32)} onClick={()=>{if(!active)return;const slots=active.materials?.length?[...active.materials]:[{name:'Material 1',color:active.color,roughness:active.roughness??.62,metalness:active.metalness??.12}];if(slots.length>=32)return;slots.push({name:'Material '+(slots.length+1),color:['#8db7a2','#d5a66b','#8b9dd0','#c47d83','#b8b8a8'][slots.length%5],roughness:.62,metalness:.08});applyScene(items.map(item=>item.id===active.id?{...item,materials:slots}:item));setSelectedMaterialSlot(slots.length-1);notify('Material slot added')}}>+ Add slot</button></div><div className="face-material-list">{(active?.materials?.length?active.materials:[{name:'Material 1',color:active?.color??'#a8b6aa',roughness:active?.roughness??.62,metalness:active?.metalness??.12}]).map((slot,index)=><button type="button" key={index} className={selectedMaterialSlot===index?'active':''} aria-pressed={selectedMaterialSlot===index} onClick={()=>setSelectedMaterialSlot(index)}><i style={{background:slot.color}}/><span>{slot.name}</span><small>{index}</small></button>)}</div>{active&&<label className="face-material-color"><span>Slot color</span><input aria-label="Selected material slot color" type="color" value={(active.materials?.[selectedMaterialSlot]??{color:active.color}).color} onChange={event=>{const slots=active.materials?.length?[...active.materials]:[{name:'Material 1',color:active.color,roughness:active.roughness??.62,metalness:active.metalness??.12}];if(!slots[selectedMaterialSlot])return;slots[selectedMaterialSlot]={...slots[selectedMaterialSlot],color:event.target.value};applyScene(items.map(item=>item.id===active.id?{...item,materials:slots}:item))}}/></label>}{active&&<div className="material-texture-control" aria-label="PBR texture maps"><span>PBR TEXTURE MAPS</span>{([{channel:'baseColor',label:'Base color',name:'mapName'},{channel:'roughness',label:'Roughness',name:'roughnessMapName'},{channel:'metalness',label:'Metalness',name:'metalnessMapName'},{channel:'normal',label:'Normal',name:'normalMapName'},{channel:'ao',label:'Ambient occlusion',name:'aoMapName'}] as const).map(entry=>{const slot=active.materials?.[selectedMaterialSlot];const fileName=slot?.[entry.name];return <div className="pbr-map-row" key={entry.channel}><div><b>{entry.label}</b><small>{fileName??'No map assigned'}</small></div><button type="button" onClick={()=>{materialTextureInput.current?.setAttribute('data-channel',entry.channel);materialTextureInput.current?.click()}}>Import</button>{fileName&&<button type="button" onClick={()=>removeMaterialTexture(entry.channel)}>Remove</button>}</div>})}<small>PNG / JPG / WEBP · max 2 MB each · 2048 × 2048 px · project image budget 3.5 MB</small></div>}<button type="button" disabled={!active?.meshData||selectedFaces.length===0} onClick={()=>{if(!active?.meshData||!active)return;try{const meshData=assignFaceMaterial(active.meshData,selectedFaces,selectedMaterialSlot);applyScene(items.map(item=>item.id===active.id?{...item,meshData}:item));notify('Material assigned to '+selectedFaces.length+' face(s)')}catch(error){notify(error instanceof Error?error.message:'Material assignment failed')}}}>Assign to selected faces</button></section><div className="mesh-selection-actions"><button disabled={!active?.meshData||selectedFaces.length===0} onClick={growSelectedFaces}>Grow</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={()=>{if(!active?.meshData||selectedFaces.length===0)return;const matches=getSimilarFaceNormalSelection(active.meshData,selectedFaces,10);setSelectedFaces(matches);notify(`${matches.length} faces with similar normals selected · 10°`)}}>Similar normal · 10°</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={()=>{if(!active?.meshData||selectedFaces.length===0)return;const matches=getSimilarFaceMaterialSelection(active.meshData,selectedFaces);setSelectedFaces(matches);notify(`${matches.length} faces with matching material selected`)}}>Same material</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={()=>{if(!active?.meshData||selectedFaces.length===0)return;try{const matches=getSimilarFaceAreaSelection(active.meshData,selectedFaces,0.05);setSelectedFaces(matches);notify(`${matches.length} faces with similar area selected`) }catch(error){notify(error instanceof Error?error.message:'Similar-area selection failed')}}}>Select similar area</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={shrinkSelectedFaces}>Shrink</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={selectConnectedFaceRegion}>Linked</button></div><button disabled={!active?.meshData||selectedFaces.length===0} onClick={()=>{if(!active?.meshData||selectedFaces.length===0)return;try{const meshData=flipSelectedFaces(active.meshData,selectedFaces);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify(`${selectedFaces.length} face normals flipped`)}catch(error){notify(error instanceof Error?error.message:'Face flip failed')}}}>Flip selected normals</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;try{const meshData=recalculateClosedMeshNormals(active.meshData);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify('Mesh normals recalculated outward')}catch(error){notify(error instanceof Error?error.message:'Normal recalculation failed')}}}>Recalculate outward normals</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={()=>{if(!active?.meshData||selectedFaces.length===0)return;try{const result=triangulateSelectedFaces(active.meshData,selectedFaces);applyScene(items.map(x=>x.id===active.id?{...x,meshData:result.mesh}:x));setSelectedFaces(result.selectedFaceIndices);notify('Triangulated '+selectedFaces.length+' selected faces into '+result.selectedFaceIndices.length+' faces')}catch(error){notify(error instanceof Error?error.message:'Face triangulation failed')}}}>Triangulate selected faces</button><button type="button" className="vertex-merge-action" disabled={!active?.meshData||selectedFaces.length===0||selectedFaces.length>=(active?.meshData?.faces.length??0)} onClick={()=>{if(!active?.meshData||!active||selectedFaces.length===0)return;try{const meshData=deleteSelectedFaces(active.meshData,selectedFaces);applyScene(items.map(item=>item.id===active.id?{...item,meshData}:item));setSelectedFaces([]);notify("Deleted "+selectedFaces.length+" selected face(s)")}catch(error){notify(error instanceof Error?error.message:"Face deletion failed")}}}>Delete selected faces</button><button disabled={!active?.meshData||selectedFaces.length===0||selectedFaces.length>=(active?.meshData?.faces.length??0)} onClick={()=>{if(!active?.meshData||!active||selectedFaces.length===0)return;try{const result=separateMeshFaces(active.meshData,selectedFaces);const newId=uid();const separatedItem:Item={...active,id:newId,name:active.name+' Part',kind:'mesh',meshData:result.separated,position:[...active.position],rotation:[...active.rotation],scale:[...active.scale],visible:true,modifiers:[]};const remainingItems=items.map(item=>item.id===active.id?{...item,kind:'mesh',meshData:result.remaining,modifiers:[]}:item);applyScene([...remainingItems,separatedItem]);setSelected(newId);setMobileTab('settings');notify('Separated '+result.separated.faces.length+' faces into '+separatedItem.name)}catch(error){notify(error instanceof Error?error.message:'Face separation failed')}}}>Separate selected faces</button><label className="uv-margin-control"><span>UV island margin <b>{(uvMargin*100).toFixed(1)}%</b></span><input aria-label="UV island margin" type="range" min="0.005" max="0.12" step="0.005" value={uvMargin} onChange={event=>setUvMargin(Number(event.target.value))}/></label><button disabled={!active?.meshData||selectedFaces.length===0} onClick={()=>{if(!active?.meshData||selectedFaces.length===0)return;try{const meshData=planarUnwrapFaces(active.meshData,selectedFaces,uvMargin);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify('Planar UV unwrap · '+selectedFaces.length+' island(s) packed')}catch(error){notify(error instanceof Error?error.message:'UV unwrap failed')}}}>Planar unwrap selected</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={()=>{if(!active?.meshData||selectedFaces.length===0)return;try{const meshData=unwrapSeamIslands(active.meshData,selectedFaces,uvMargin);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify('Seam-aware UV unwrap · islands split by marked edges')}catch(error){notify(error instanceof Error?error.message:'Seam-aware UV unwrap failed')}}}>Unwrap seam islands</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={()=>{if(!active?.meshData||!selectedFaces.length)return;try{const meshData=packUvIslands(active.meshData,selectedFaces,uvMargin);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify('UV islands repacked into 0–1 atlas')}catch(error){notify(error instanceof Error?error.message:'UV packing failed')}}}>Pack UV islands</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={()=>{if(!active?.meshData||!selectedFaces.length)return;try{const meshData=projectCurvedUVs(active.meshData,selectedFaces,uvMargin);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify('Curved spherical UV projection complete')}catch(error){notify(error instanceof Error?error.message:'Curved UV projection failed')}}}>Curved projection</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;try{const overlaps=inspectUvOverlaps(active.meshData);notify(overlaps.length?overlaps.length+' overlapping UV island pair(s)':'No UV overlaps detected')}catch(error){notify(error instanceof Error?error.message:'UV overlap inspection failed')}}}>Check UV overlaps</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;try{const report=inspectMeshDiagnostics(active.meshData);notify('Mesh check · '+report.boundaryEdges+' boundary · '+report.nonManifoldEdges+' non-manifold · '+report.looseVertices+' loose vertices · '+report.degenerateFaces+' degenerate faces')}catch(error){notify(error instanceof Error?error.message:'Mesh diagnostics failed')}}}>Inspect mesh integrity</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={extrudeSelected}>Extrude</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={insetSelected}>Inset</button><button disabled={!active?.meshData||selectedFaces.length===0} onClick={bevelSelected}>Bevel</button>{active?.meshData&&selectedFaces.length>0?<UVEditor mesh={active.meshData} faceIndices={selectedFaces} onSelectionChange={setSelectedFaces} onCommit={meshData=>{applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify('UV islands moved')}}/>:<div className="uv-selection-hint">Select one or more faces to edit their UV islands</div>}</>:meshSelection==='vertex'?<><span>{selectedVertices.length===0?'Tap vertices to select · Tap again to remove':'Vertices selected: '+selectedVertices.length}</span><button className="vertex-merge-action" disabled={!active?.meshData||selectedVertices.length===0} onClick={()=>{if(!active?.meshData||!active)return;try{const removedFaces=active.meshData.faces.filter(face=>face.vertices.some(vertex=>selectedVertices.includes(vertex))).length;const meshData=deleteSelectedVertices(active.meshData,selectedVertices);applyScene(items.map(item=>item.id===active.id?{...item,meshData}:item));setSelectedVertices([]);setSelectedEdges([]);setSelectedFaces([]);notify('Deleted '+selectedVertices.length+' vertices and '+removedFaces+' connected face(s)')}catch(error){notify(error instanceof Error?error.message:'Vertex deletion failed')}}}>Delete vertices + faces</button><button className={proportionalEditing?'active':''} onClick={()=>setProportionalEditing(value=>!value)}>{proportionalEditing?'Proportional editing · ON':'Proportional editing · OFF'}</button>{proportionalEditing&&<label className="proportional-radius-control"><span>Influence radius <b>{proportionalRadius.toFixed(1)}</b></span><input aria-label="Proportional editing radius" type="range" min="0.25" max="5" step="0.25" value={proportionalRadius} onChange={event=>setProportionalRadius(Number(event.target.value))}/></label>}<section className="sculpt-controls" aria-label="Sculpt brushes"><strong>SCULPT BRUSHES</strong><label>Brush<select aria-label="Sculpt brush" value={sculptBrush} onChange={event=>setSculptBrush(event.target.value as SculptBrush)}><option value="draw">Draw</option><option value="inflate">Inflate</option><option value="smooth">Smooth</option></select></label><label>Radius · {sculptRadius.toFixed(2)}<input aria-label="Sculpt radius" type="range" min="0.25" max="5" step="0.25" value={sculptRadius} onChange={event=>setSculptRadius(Number(event.target.value))}/></label><label>Strength · {sculptStrength.toFixed(2)}<input aria-label="Sculpt strength" type="range" min="0.05" max="1" step="0.05" value={sculptStrength} onChange={event=>setSculptStrength(Number(event.target.value))}/></label><button type="button" className={sculptMode?'active':''} aria-pressed={sculptMode} disabled={!active?.meshData} onClick={()=>setSculptMode(value=>!value)}>Sculpt mode · {sculptMode?'ON':'OFF'}</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;try{const source=active.meshData;const indices=selectedVertices.length?selectedVertices:source.vertices.map((_,i)=>i);const center: [number,number,number]=[0,0,0];if(selectedVertices.length){for(const index of indices){center[0]+=source.vertices[index][0]/indices.length;center[1]+=source.vertices[index][1]/indices.length;center[2]+=source.vertices[index][2]/indices.length}}else{for(let axis=0;axis<3;axis++){const values=source.vertices.map(vertex=>vertex[axis]);center[axis]=(Math.min(...values)+Math.max(...values))/2}}const meshData=sculptMesh(source,center,sculptRadius,sculptStrength,sculptBrush);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify(sculptBrush+' sculpt brush applied · '+indices.length+' anchor vertices')}catch(error){notify(error instanceof Error?error.message:'Sculpt brush failed')}}}>Apply sculpt brush</button><small>Turn Sculpt mode ON, then drag directly over the mesh to paint a continuous stroke. One stroke creates one undo step. The button below remains available for a single centered dab.</small></section><div className="vertex-move-controls">{(['X','Y','Z'] as const).flatMap((axis,index)=>[-1,1].map(direction=><button key={axis+direction} disabled={!active?.meshData||selectedVertices.length===0} onClick={()=>moveSelectedVertices(index as 0|1|2,direction as -1|1)}>{axis}{direction>0?'+':'−'}</button>))}</div><button className="vertex-merge-action" disabled={!active?.meshData||selectedVertices.length<2} onClick={mergeSelectedVertices}>Merge selected vertices</button><section className="sculpt-controls" aria-label="Vertex slide controls"><strong>VERTEX SLIDE</strong><label>Offset · {vertexSlideAmount.toFixed(2)}<input aria-label="Vertex slide offset" type="range" min="-1" max="1" step="0.05" value={vertexSlideAmount} onChange={event=>setVertexSlideAmount(Number(event.target.value))}/></label><button disabled={!active?.meshData||selectedVertices.length===0||Math.abs(vertexSlideAmount)<0.001} onClick={()=>{if(!active?.meshData||!selectedVertices.length)return;try{const meshData=slideVertices(active.meshData,selectedVertices,vertexSlideAmount);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify('Vertex slide '+(vertexSlideAmount>0?'+':'')+vertexSlideAmount.toFixed(2)+' applied')}catch(error){notify(error instanceof Error?error.message:'Vertex slide failed')}}}>Apply vertex slide</button><small>Signed offset · preview value is applied as one undoable edit.</small></section><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;try{const result=mergeVerticesByDistance(active.meshData,0.001);applyScene(items.map(x=>x.id===active.id?{...x,meshData:result.mesh}:x));setSelectedVertices([]);setSelectedEdges([]);setSelectedFaces([]);notify(result.mergedVertices?`Welded ${result.mergedVertices} nearby vertices · 0.001 units`:"No vertices were within the merge distance")}catch(error){notify(error instanceof Error?error.message:"Merge by distance failed")}}}>Merge by distance · 0.001</button><button disabled={!active?.meshData||selectedVertices.length===0} onClick={()=>{if(!active?.meshData||!selectedVertices.length)return;const matches=getConnectedVertexSelection(active.meshData,selectedVertices);setSelectedVertices(matches);notify(`${matches.length} connected vertices selected`)}}>Select linked vertices</button><button disabled={!active?.meshData||selectedVertices.length===0} onClick={()=>{if(!active?.meshData||!selectedVertices.length)return;const matches=growVertexSelection(active.meshData,selectedVertices);setSelectedVertices(matches);notify(matches.length+' vertices after Grow')}}>Grow vertices</button><button disabled={!active?.meshData||selectedVertices.length===0} onClick={()=>{if(!active?.meshData||!selectedVertices.length)return;const matches=shrinkVertexSelection(active.meshData,selectedVertices);setSelectedVertices(matches);notify(matches.length+' vertices after Shrink')}}>Shrink vertices</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;const loose=getLooseVertexSelection(active.meshData);setSelectedVertices(loose);notify(`${loose.length} loose vertices selected`)}}>Select loose vertices</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;try{const result=removeLooseVertices(active.meshData);applyScene(items.map(x=>x.id===active.id?{...x,meshData:result.mesh}:x));setSelectedVertices([]);setSelectedEdges([]);setSelectedFaces([]);notify(result.removed.length? `Removed ${result.removed.length} loose vertices`:'No loose vertices to remove')}catch(error){notify(error instanceof Error?error.message:'Loose vertex cleanup failed')}}}>Remove loose vertices</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;const boundary=getBoundaryVertexSelection(active.meshData);setSelectedVertices(boundary);notify(`${boundary.length} boundary vertices selected`)}}>Select boundary vertices</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;const nonManifold=getNonManifoldVertexSelection(active.meshData);setSelectedVertices(nonManifold);notify(`${nonManifold.length} non-manifold vertices selected`)}}>Select non-manifold vertices</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;const matches=getVertexValenceSelection(active.meshData,3);setSelectedVertices(matches);notify(`${matches.length} vertices with valence 3 selected`)}}>Select valence 3</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;const matches=getVertexValenceSelection(active.meshData,4);setSelectedVertices(matches);notify(`${matches.length} vertices with valence 4 selected`)}}>Select valence 4</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;const matches=getVertexValenceSelection(active.meshData,5,Number.MAX_SAFE_INTEGER);setSelectedVertices(matches);notify(`${matches.length} vertices with valence 5+ selected`)}}>Select valence 5+</button></>:<><span>{selectedEdges.length===0?'Tap edges to select · Tap again to remove':'Edges selected: '+selectedEdges.length} · UV seams: {active?.meshData?.seams?.length??0}</span><button className="vertex-merge-action" disabled={!active?.meshData||selectedEdges.length===0} onClick={()=>{if(!active?.meshData||!active)return;try{const selectedKeys=new Set(selectedEdges.map(index=>{const [a,b]=active.meshData!.edges[index];return a<b?a+':'+b:b+':'+a}));const removedFaces=active.meshData.faces.filter(face=>face.vertices.some((vertex,corner)=>{const next=face.vertices[(corner+1)%face.vertices.length];return selectedKeys.has(vertex<next?vertex+':'+next:next+':'+vertex)})).length;const meshData=deleteSelectedEdges(active.meshData,selectedEdges);applyScene(items.map(item=>item.id===active.id?{...item,meshData}:item));setSelectedVertices([]);setSelectedEdges([]);setSelectedFaces([]);notify('Deleted '+selectedEdges.length+' edges and '+removedFaces+' adjacent face(s)')}catch(error){notify(error instanceof Error?error.message:'Edge deletion failed')}}}>Delete edges + faces</button><button disabled={!active?.meshData||selectedEdges.length===0} onClick={()=>{if(!active?.meshData||!selectedEdges.length)return;const matches=getConnectedEdgeSelection(active.meshData,selectedEdges);setSelectedEdges(matches);notify(`${matches.length} connected edges selected`)}}>Select linked edges</button><button disabled={!active?.meshData||selectedEdges.length===0} onClick={()=>{if(!active?.meshData||!selectedEdges.length)return;const matches=growEdgeSelection(active.meshData,selectedEdges);setSelectedEdges(matches);notify(matches.length+' edges after Grow')}}>Grow edges</button><button disabled={!active?.meshData||selectedEdges.length===0} onClick={()=>{if(!active?.meshData||!selectedEdges.length)return;const matches=shrinkEdgeSelection(active.meshData,selectedEdges);setSelectedEdges(matches);notify(matches.length+' edges after Shrink')}}>Shrink edges</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;const matches=getBoundaryEdgeSelection(active.meshData);setSelectedEdges(matches);notify(matches.length+' boundary edge(s) selected')}}>Select boundary edges</button><button disabled={!active?.meshData||!(active.meshData.seams?.length)} onClick={()=>{if(!active?.meshData)return;const matches=getSeamEdgeSelection(active.meshData);setSelectedEdges(matches);notify(matches.length+' marked UV seam(s) selected')}}>Select marked seams</button><button disabled={!active?.meshData||selectedEdges.length===0} onClick={()=>{if(!active?.meshData||selectedEdges.length===0)return;try{const meshData=setEdgeSeams(active.meshData,selectedEdges,true);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify(selectedEdges.length+' UV seam(s) marked')}catch(error){notify(error instanceof Error?error.message:'UV seam marking failed')}}}>Mark seam</button><button disabled={!active?.meshData||selectedEdges.length===0} onClick={()=>{if(!active?.meshData||selectedEdges.length===0)return;try{const meshData=setEdgeSeams(active.meshData,selectedEdges,false);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify(selectedEdges.length+' UV seam(s) cleared')}catch(error){notify(error instanceof Error?error.message:'UV seam removal failed')}}}>Clear seam</button><section className="sculpt-controls" aria-label="Edge slide controls"><strong>EDGE SLIDE</strong><label>Offset · {edgeSlideAmount.toFixed(2)}<input aria-label="Edge slide offset" type="range" min="-1" max="1" step="0.05" value={edgeSlideAmount} onChange={event=>setEdgeSlideAmount(Number(event.target.value))}/></label><button disabled={!active?.meshData||selectedEdges.length===0||Math.abs(edgeSlideAmount)<0.001} onClick={()=>{if(!active?.meshData||!selectedEdges.length)return;try{const meshData=slideEdgeLoop(active.meshData,selectedEdges,edgeSlideAmount);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify('Edge slide '+(edgeSlideAmount>0?'+':'')+edgeSlideAmount.toFixed(2)+' applied')}catch(error){notify(error instanceof Error?error.message:'Edge slide failed')}}}>Apply edge slide</button><small>One connected manifold quad chain · one undoable edit.</small></section><button disabled={!active?.meshData||selectedEdges.length===0} onClick={()=>{if(!active?.meshData||selectedEdges.length===0)return;try{const meshData=splitEdges(active.meshData,selectedEdges);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));setSelectedEdges([]);notify('Edges subdivided')}catch(error){notify(error instanceof Error?error.message:'Edge split failed')}}}>Subdivide edges</button><button disabled={!active?.meshData||selectedEdges.length<3} onClick={()=>{if(!active?.meshData||selectedEdges.length<3)return;try{const meshData=fillBoundaryLoop(active.meshData,selectedEdges);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));setSelectedEdges([]);notify('Boundary loop filled')}catch(error){notify(error instanceof Error?error.message:'Boundary fill failed')}}}>Fill boundary loop</button><button disabled={!active?.meshData||selectedEdges.length<8} onClick={()=>{if(!active?.meshData||selectedEdges.length<8)return;try{const meshData=gridFillBoundaryLoop(active.meshData,selectedEdges);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));setSelectedEdges([]);notify('Grid Fill · '+(meshData.faces.length-active.meshData.faces.length)+' quad(s) created')}catch(error){notify(error instanceof Error?error.message:'Grid Fill failed')}}}>Grid Fill</button><button disabled={!active?.meshData||selectedEdges.length<6} onClick={()=>{if(!active?.meshData||selectedEdges.length<6)return;try{const meshData=bridgeBoundaryLoops(active.meshData,selectedEdges);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));setSelectedEdges([]);notify('Boundary loops bridged')}catch(error){notify(error instanceof Error?error.message:'Boundary bridge failed')}}}>Bridge boundary loops</button><button disabled={!active?.meshData||selectedEdges.length===0} onClick={()=>{if(!active?.meshData||selectedEdges.length===0)return;try{const meshData=dissolveCoplanarEdges(active.meshData,selectedEdges);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));setSelectedEdges([]);notify('Selected coplanar edges dissolved')}catch(error){notify(error instanceof Error?error.message:'Edge dissolve failed')}}}>Dissolve edges</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;const boundary=getBoundaryEdgeSelection(active.meshData);setSelectedEdges(boundary);notify(`${boundary.length} boundary edges selected`)}}>Select boundary</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;const nonManifold=getNonManifoldEdgeSelection(active.meshData);setSelectedEdges(nonManifold);notify(`${nonManifold.length} non-manifold edges selected`)}}>Select non-manifold</button><button disabled={!active?.meshData} onClick={()=>{if(!active?.meshData)return;try{const sharp=getSharpEdgeSelection(active.meshData,30);setSelectedEdges(sharp);notify(sharp.length+' sharp edges selected · 30°')}catch(error){notify(error instanceof Error?error.message:'Sharp-edge selection failed')}}}>Select sharp · 30°</button><button disabled={!active?.meshData||selectedEdges.length===0} onClick={()=>{if(!active?.meshData||selectedEdges.length===0)return;const loop=getEdgeLoopSelection(active.meshData,selectedEdges);setSelectedEdges(loop);notify(`${loop.length} connected edges in loop selected`)}}>Select edge loop</button><button disabled={!active?.meshData||selectedEdges.length===0} onClick={()=>{if(!active?.meshData||selectedEdges.length===0)return;const ring=getEdgeRingSelection(active.meshData,selectedEdges);setSelectedEdges(ring);notify(`${ring.length} opposite edges in ring selected`)}}>Select edge ring</button><button disabled={!active?.meshData||selectedEdges.length!==1} onClick={()=>{if(!active?.meshData||selectedEdges.length!==1)return;try{const meshData=loopCutEdge(active.meshData,selectedEdges[0]);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));setSelectedEdges([]);notify('Loop cut applied')}catch(error){notify(error instanceof Error?error.message:'Loop cut failed')}}}>Loop cut</button></>}</>}</div>
  const mobileTools=<><div className="mobile-tool-strip"><button className={tool==='select'?'active':''} onClick={()=>setTool('select')}><MousePointer2 size={15}/> Select</button><button className={tool==='translate'?'active':''} onClick={()=>setTool('translate')}><Move3D size={15}/> Move</button><button className={tool==='rotate'?'active':''} onClick={()=>setTool('rotate')}><Rotate3D size={15}/> Rotate</button><button className={tool==='scale'?'active':''} onClick={()=>setTool('scale')}><Maximize2 size={15}/> Scale</button><button type="button" className={snapEnabled?'active':''} aria-pressed={snapEnabled} onClick={()=>setSnapEnabled(value=>!value)}>Snap {snapEnabled?'ON':'OFF'}</button><label className="transform-snap-step"><span>Step</span><select aria-label="Transform snap step" value={snapStep} onChange={event=>setSnapStep(Number(event.target.value))}><option value={0.1}>0.1</option><option value={0.25}>0.25</option><option value={0.5}>0.5</option><option value={1}>1.0</option></select></label></div><div className="transform-options" aria-label="Transform orientation and axis constraints"><div className="transform-option-row"><span>ORIENTATION</span><div role="group" aria-label="Transform orientation"><button type="button" className={transformSpace==='world'?'active':''} aria-pressed={transformSpace==='world'} onClick={()=>setTransformSpace('world')}>Global</button><button type="button" className={transformSpace==='local'?'active':''} aria-pressed={transformSpace==='local'} onClick={()=>setTransformSpace('local')}>Local</button></div></div><div className="transform-option-row"><span>AXIS CONSTRAINTS</span><div role="group" aria-label="Transform axis constraints">{(['X','Y','Z'] as const).map((axis,index)=><button type="button" key={axis} className={transformAxes[index]?'active':''} aria-label={'Constrain '+axis+' axis'} aria-pressed={transformAxes[index]} onClick={()=>setTransformAxes(current=>current.map((value,i)=>i===index?(current.filter(Boolean).length===1&&value?true:!value):value) as [boolean,boolean,boolean])}>{axis}</button>)}</div></div><small>At least one axis remains enabled.</small></div><div className="transform-options" aria-label="Geometry snapping"><label>SNAP TARGET<select aria-label="Geometry snap target" value={geometrySnapTarget} onChange={event=>setGeometrySnapTarget(event.target.value as 'vertex'|'edge'|'face')}><option value="vertex">Nearest vertex</option><option value="edge">Nearest point on edge</option><option value="face">Nearest point on face</option></select></label><button type="button" disabled={!active||items.filter(item=>item.visible&&item.id!==active.id&&item.kind!=='reference').length===0} onClick={snapSelectedToGeometry}>Snap origin to geometry</button><small>One-shot alignment to the nearest feature on another visible mesh; use Undo to restore.</small></div></>
  const completeKnifeStroke=(preview:{itemId:string;faceIndex:number;points:Vec3[];faceIndices:number[]})=>{setKnifePreview(preview);setKnifeMode(false);notify('Knife preview ready · confirm to cut or cancel to discard')}
  const commitSculptStroke=(itemId:string,centers:Vec3[])=>{const target=items.find(item=>item.id===itemId);if(!target?.meshData)return;try{const meshData=sculptMeshStroke(target.meshData,centers,sculptRadius,sculptStrength,sculptBrush);applyScene(items.map(item=>item.id===itemId?{...item,meshData}:item));notify(sculptBrush+' stroke applied · '+centers.length+' touch samples')}catch(error){notify(error instanceof Error?error.message:'Sculpt stroke failed')}}
  const applyScene=(next:Item[])=>{hasUserEditedRef.current=true;const normalized=next.map(item=>{const previous=items.find(current=>current.id===item.id);return item.meshData?{...item,meshData:preserveEdgeSeams(previous?.meshData,item.meshData)}:item});setItems(normalized);setHistory(prev=>[...prev.slice(0,historyIndex+1),normalized.map(x=>({...x,position:[...x.position] as [number,number,number],rotation:[...x.rotation] as [number,number,number],scale:[...x.scale] as [number,number,number]}))].slice(-60));setHistoryIndex(i=>Math.min(i+1,59))}
  const applySafeOptimization=(itemId:string)=>{
    const target=items.find(item=>item.id===itemId)
    if(!target)return
    const startedAt=window.performance.now()
    try{
      const source=target.meshData?evaluateMeshModifiers(target.meshData,target.modifiers??[]):createEditableMesh(target)
      const sourceValidation=validateMeshData(source)
      if(!sourceValidation.valid){
        notify(`Optimization blocked: invalid source mesh · ${sourceValidation.errors[0]||'topology validation failed'}`)
        return
      }
      const planarMerged=mergeCoplanarTriangles(source)
      const optimized=simplifyCollinearVertices(planarMerged)
      const resultValidation=validateMeshData(optimized)
      if(!resultValidation.valid){
        notify(`Optimization blocked: output validation failed · ${resultValidation.errors[0]||'topology validation failed'}`)
        return
      }
      const triangles=(mesh:MeshData)=>mesh.faces.reduce((sum,face)=>sum+Math.max(0,face.vertices.length-2),0)
      const trianglesBefore=triangles(source)
      const trianglesAfter=triangles(optimized)
      const facesBefore=source.faces.length
      const facesAfter=optimized.faces.length
      if(trianglesAfter>=trianglesBefore && facesAfter>=facesBefore){notify('No safe geometry reduction found');return}
      const elapsedMs=Math.max(0,window.performance.now()-startedAt)
      const report:OptimizationReport={
        id:target.id,name:target.name,
        verticesBefore:source.vertices.length,verticesAfter:optimized.vertices.length,
        facesBefore,facesAfter,trianglesBefore,trianglesAfter,
        reductionPercent:trianglesBefore>0?Number(((trianglesBefore-trianglesAfter)/trianglesBefore*100).toFixed(1)):0,
        elapsedMs:Number(elapsedMs.toFixed(2)),
      }
      applyScene(items.map(item=>item.id===itemId?{...item,meshData:optimized,modifiers:[]}:item))
      setOptimizationReport(report)
      setOptimizationPlan(null)
      notify(`Geometry optimized: ${(trianglesBefore-trianglesAfter).toLocaleString()} triangles saved`)
    }catch(error){notify(error instanceof Error?error.message:'Optimization failed')}
  }
  const undo=()=>{if(historyIndex<=0)return;const next=history[historyIndex-1];setItems(next);setHistoryIndex(i=>i-1);setOptimizationReport(null);notify('Cambio deshecho')}
  const redo=()=>{if(historyIndex>=history.length-1)return;const next=history[historyIndex+1];setItems(next);setHistoryIndex(i=>i+1);setOptimizationReport(null);notify('Cambio restaurado')}
  const notify=(s:string)=>{setToast(s);window.setTimeout(()=>setToast(''),4500)}
  useEffect(()=>{
    let mounted=true
    const hydrate=async()=>{
      try{
        const stored=await loadProjectDocument<Item>()
        if(!mounted)return
        if(stored){
          const activeScene=stored.scenes.find(scene=>scene.id===stored.activeSceneId)||stored.scenes[0]
          if(activeScene&&!hasUserEditedRef.current){
            setItems(activeScene.objects.map(item=>({...item,collection:item.collection||activeScene.name})))
            setSelected(activeScene.objects[0]?.id||null)
            setSelectedIds(activeScene.objects[0]?.id?[activeScene.objects[0].id]:[])
            setProjectName(stored.name)
            projectCreatedAt.current=stored.createdAt
          }
        }else{
          const legacyText=localStorage.getItem('riw3d-scene')
          const legacyRaw=legacyText?JSON.parse(legacyText):null
          const migrated=migrateLegacyProject<Item>(legacyRaw,initialItemsRef.current)
          await saveProjectDocument(migrated)
          projectCreatedAt.current=migrated.createdAt
          if(!hasUserEditedRef.current)setProjectName(migrated.name)
        }
        setStorageMode('indexeddb')
      }catch{
        if(mounted)setStorageMode('legacy')
      }finally{
        if(mounted)setStorageReady(true)
      }
    }
    void hydrate()
    return()=>{mounted=false}
  },[])
  useEffect(()=>{
    if(!storageReady)return
    setSaved(false)
    const projectDocument=createProjectDocument(items,projectName,projectCreatedAt.current)
    projectDocument.updatedAt=new Date().toISOString()
    const persist=async(reason:'autosave'|'visibility',makeRecovery:boolean)=>{
      let indexedDbSaved=false
      try{
        await saveProjectDocument(projectDocument)
        indexedDbSaved=true
        setStorageMode('indexeddb')
      }catch{
        setStorageMode('legacy')
      }
      try{localStorage.setItem('riw3d-scene',JSON.stringify(items))}catch{}
      if(indexedDbSaved&&makeRecovery){
        try{
          await saveRecoverySnapshot(projectDocument,reason)
          lastRecoveryAt.current=Date.now()
        }catch{}
      }
      if(!indexedDbSaved){
        try{localStorage.setItem('riw3d-project-fallback',JSON.stringify(projectDocument))}catch{}
      }
      setSaved(indexedDbSaved||localStorage.getItem('riw3d-scene')!==null)
    }
    const timer=window.setTimeout(()=>{void persist('autosave',Date.now()-lastRecoveryAt.current>30000)},650)
    const flush=()=>{void persist('visibility',true)}
    const onVisibility=()=>{if(document.visibilityState==='hidden')flush()}
    document.addEventListener('visibilitychange',onVisibility)
    window.addEventListener('pagehide',flush)
    return()=>{
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange',onVisibility)
      window.removeEventListener('pagehide',flush)
    }
  },[items,projectName,storageReady])
  const addObject=(kind:string)=>{const name=kind[0].toUpperCase()+kind.slice(1);const item:Item={id:uid(),name,kind,position:[items.length%3-1,.55,Math.floor(items.length/3)],rotation:[0,0,0],scale:[1,1,1],color:'#a8b6aa',visible:true,collection:'Scene'};applyScene([...items,item]);setSelected(item.id);setShowCreate(false);setMobileTab('settings');notify(name+' añadido')}
  const addMaterialTexture=async(file?:File,channel:MaterialTextureChannel='baseColor')=>{
    if(!file||!active)return
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)){notify('Usa PNG, JPG o WEBP para mapas PBR');return}
    if(file.size>2*1024*1024){notify('El mapa supera el límite de 2 MB');return}
    const fields=['mapData','roughnessMapData','metalnessMapData','normalMapData','aoMapData'] as const
    const storedAssetBytes=items.reduce((sum,item)=>sum+(item.imageData?.length??0)+(item.materials??[]).reduce((total,slot)=>total+fields.reduce((bytes,key)=>bytes+(slot[key]?.length??0),0),0),0)
    if(storedAssetBytes+file.size*1.4>3.5*1024*1024){notify('El proyecto alcanzó el límite local de 3.5 MB para imágenes y mapas');return}
    try{
      const bitmap=await createImageBitmap(file)
      const validDimensions=bitmap.width<=2048&&bitmap.height<=2048
      bitmap.close()
      if(!validDimensions){notify('El mapa debe medir como máximo 2048 × 2048 px');return}
      const imageData=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(new Error('No se pudo leer el mapa'));reader.onerror=()=>reject(new Error('No se pudo leer el mapa'));reader.readAsDataURL(file)})
      if(!/^data:image\/(png|jpeg|webp);base64,/.test(imageData))throw new Error('Formato de mapa no válido')
      const slots=active.materials?.length?[...active.materials]:[{name:'Material 1',color:active.color,roughness:active.roughness??.62,metalness:active.metalness??.12}]
      if(!slots[selectedMaterialSlot])throw new Error('Selecciona un slot de material válido')
      const fieldsByChannel={baseColor:['mapData','mapName'],roughness:['roughnessMapData','roughnessMapName'],metalness:['metalnessMapData','metalnessMapName'],normal:['normalMapData','normalMapName'],ao:['aoMapData','aoMapName']} as const
      const [dataKey,nameKey]=fieldsByChannel[channel]
      slots[selectedMaterialSlot]={...slots[selectedMaterialSlot],[dataKey]:imageData,[nameKey]:file.name.slice(0,80)}
      applyScene(items.map(item=>item.id===active.id?{...item,materials:slots}:item))
      notify((channel==='baseColor'?'Base color':channel[0].toUpperCase()+channel.slice(1))+' map loaded in '+slots[selectedMaterialSlot].name)
    }catch(error){notify(error instanceof Error?error.message:'No se pudo cargar el mapa')}
  }
  const removeMaterialTexture=(channel:MaterialTextureChannel)=>{
    if(!active)return
    const slots=active.materials?.length?[...active.materials]:[{name:'Material 1',color:active.color,roughness:active.roughness??.62,metalness:active.metalness??.12}]
    const fieldsByChannel={baseColor:['mapData','mapName'],roughness:['roughnessMapData','roughnessMapName'],metalness:['metalnessMapData','metalnessMapName'],normal:['normalMapData','normalMapName'],ao:['aoMapData','aoMapName']} as const
    const [dataKey,nameKey]=fieldsByChannel[channel]
    if(!slots[selectedMaterialSlot]?.[dataKey])return
    const slot={...slots[selectedMaterialSlot]};delete slot[dataKey];delete slot[nameKey];slots[selectedMaterialSlot]=slot
    applyScene(items.map(item=>item.id===active.id?{...item,materials:slots}:item))
    notify('PBR map removed')
  }
  const addReference=(file?:File)=>{
    if(!file)return
    if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)){notify('Usa PNG, JPG, WEBP o GIF');return}
    const storedImageBytes=items.reduce((sum,x)=>sum+(x.imageData?.length||0),0)
    if(storedImageBytes+file.size*1.4>3.5*1024*1024){notify('El espacio total de referencias del proyecto llegó al límite local');return}
    if(file.size>2*1024*1024){notify('La imagen supera el límite de 2 MB');return}
    const poses:Record<ReferenceView,{position:[number,number,number];rotation:[number,number,number]}> = {
      front:{position:[0,1,2],rotation:[0,0,0]},
      side:{position:[2,1,0],rotation:[0,Math.PI/2,0]},
      rear:{position:[0,1,-2],rotation:[0,Math.PI,0]},
      top:{position:[0,3,0],rotation:[-Math.PI/2,0,0]},
      interior:{position:[0,1,0.8],rotation:[0,0,0]},
    }
    const pose=poses[referenceView]
    const reader=new FileReader()
    reader.onload=()=>{
      const imageData=String(reader.result||'')
      if(!imageData.startsWith('data:image/')){notify('No se pudo leer la imagen');return}
      const item:Item={id:uid(),name:file.name.replace(/\\.[^.]+$/,'').slice(0,48)||'Image reference',kind:'reference',referenceView,position:pose.position,rotation:pose.rotation,scale:[2,2,1],color:'#ffffff',visible:true,imageData,collection:'References'}
      applyScene([...items,item]);setSelected(item.id);setShowCreate(false);setMobileTab('settings')
      notify('Referencia '+referenceView.toUpperCase()+' añadida')
    }
    reader.onerror=()=>notify('No se pudo abrir la imagen')
    reader.readAsDataURL(file)
  }

  const importGLB=async(file?:File)=>{
    if(!file)return
    if(!file.name.toLowerCase().endsWith('.glb')){notify('Por ahora importa archivos .GLB');return}
    if(file.size>50*1024*1024){notify('El modelo supera el límite de 50 MB');return}
    try{
      const gltf=await new GLTFLoader().parseAsync(await file.arrayBuffer(),'')
      gltf.scene.updateMatrixWorld(true)
      const imported:Item[]=[]
      let skipped=0
      gltf.scene.traverse(object=>{
        if(!(object instanceof THREE.Mesh)||(object as THREE.SkinnedMesh).isSkinnedMesh||imported.length>=100)return
        const mesh=object as THREE.Mesh
        const geometry=mesh.geometry.clone()
        try{
          const name=(mesh.name||file.name.replace(/\\.glb$/i,'')||'Imported mesh').slice(0,48)
          const meshData=geometryToMeshData(geometry,name)
          const position=new THREE.Vector3()
          const quaternion=new THREE.Quaternion()
          const scale=new THREE.Vector3()
          mesh.matrixWorld.decompose(position,quaternion,scale)
          const rotation=new THREE.Euler().setFromQuaternion(quaternion,'XYZ')
          const material=(Array.isArray(mesh.material)?mesh.material[0]:mesh.material) as THREE.MeshStandardMaterial
          imported.push({
            id:uid(),name,kind:'mesh',
            position:position.toArray() as [number,number,number],
            rotation:[rotation.x,rotation.y,rotation.z],
            scale:scale.toArray() as [number,number,number],
            color:material.color?'#'+material.color.getHexString():'#a8b6aa',
            visible:mesh.visible,meshData,collection:'Imported',
            roughness:material.roughness??.62,metalness:material.metalness??.12,
          })
        }catch{skipped++}
        finally{geometry.dispose()}
      })
      if(!imported.length){notify('No se encontraron mallas GLB editables');return}
      applyScene([...items,...imported])
      setSelected(imported[imported.length-1].id)
      setShowCreate(false)
      setMobileTab('settings')
      notify('Modelo importado: '+imported.length+' mallas'+(skipped?' · '+skipped+' omitidas':''))
    }catch(error){notify(error instanceof Error?'GLB no válido: '+error.message:'No se pudo importar el modelo')}
  }

  const startMeshEdit=()=>{if(!active)return;try{if(!active.meshData){const meshData=createEditableMesh(active);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x))}setMeshEdit(true);setSelectedFaces([]);notify('Modo edición de malla activado')}catch(error){notify(error instanceof Error?error.message:'No se pudo convertir a malla')}}
  function extrudeSelected(){if(!active?.meshData||selectedFaces.length===0)return;try{const meshData=extrudeFaces(active.meshData,selectedFaces,0.5);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));setSelectedFaces([]);notify('Caras extruidas')}catch(error){notify(error instanceof Error?error.message:'No se pudo extruir')}}

  function insetSelected(){if(!active?.meshData||selectedFaces.length===0)return;try{const meshData=insetFaces(active.meshData,selectedFaces,0.2);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));setSelectedFaces([]);notify('Caras inset aplicadas')}catch(error){notify(error instanceof Error?error.message:'No se pudo aplicar inset')}}

  function moveSelectedVertices(axis:0|1|2,direction:-1|1){if(!active?.meshData||selectedVertices.length===0)return;try{const delta:[number,number,number]=[0,0,0];delta[axis]=direction*0.25;const meshData=proportionalEditing?moveVerticesProportionally(active.meshData,selectedVertices,delta,proportionalRadius):moveVertices(active.meshData,selectedVertices,delta);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));notify((proportionalEditing?'Proportional move · ':'')+selectedVertices.length+' vertices moved '+ 'XYZ'[axis]+(direction>0?'+':'−'))}catch(error){notify(error instanceof Error?error.message:'Vertex move failed')}}

  function mergeSelectedVertices(){if(!active?.meshData||selectedVertices.length<2)return;try{const count=selectedVertices.length;const meshData=mergeVertices(active.meshData,selectedVertices);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));setSelectedVertices([]);setSelectedEdges([]);setSelectedFaces([]);notify(count+' vertices merged')}catch(error){notify(error instanceof Error?error.message:'Vertex merge failed')}}

  function bevelSelected(){if(!active?.meshData||selectedFaces.length===0)return;try{const meshData=bevelFaces(active.meshData,selectedFaces,0.15,0.08);applyScene(items.map(x=>x.id===active.id?{...x,meshData}:x));setSelectedFaces([]);notify('Bevel aplicado a las caras')}catch(error){notify(error instanceof Error?error.message:'No se pudo aplicar bevel')}}

  function growSelectedFaces(){if(!active?.meshData||selectedFaces.length===0)return;const next=growFaceSelection(active.meshData,selectedFaces);setSelectedFaces(next);notify('Selección ampliada a '+next.length+' caras')}
  function shrinkSelectedFaces(){if(!active?.meshData||selectedFaces.length===0)return;const next=shrinkFaceSelection(active.meshData,selectedFaces);setSelectedFaces(next);notify('Selección reducida a '+next.length+' caras')}
  function selectConnectedFaceRegion(){if(!active?.meshData||selectedFaces.length===0)return;const next=selectConnectedFaces(active.meshData,selectedFaces);setSelectedFaces(next);notify('Región conectada: '+next.length+' caras')}

  const update=(key:keyof Item,value:any)=>{if(!active)return;applyScene(items.map(x=>x.id===active.id?{...x,[key]:value}:x))}
  const commitTransform=(id:string,transform:Pick<Item,'position'|'rotation'|'scale'>)=>{applyScene(items.map(x=>x.id===id?{...x,position:transform.position,rotation:transform.rotation,scale:transform.scale}:x));notify('Transformación aplicada')}
  const handleObjectSelection=(id:string,additive:boolean)=>{const next=additive?(selectedIds.includes(id)?selectedIds.filter(value=>value!==id):[...selectedIds,id]):[id];setSelectedIds(next);setSelected(additive?(next.includes(id)?id:next[next.length-1]??null):id)}
  const applyMultiTransform=()=>{try{const targets=items.filter(item=>selectedIds.includes(item.id));const next=applyMultiObjectTransform(items,selectedIds,multiPivotMode,multiRotation,multiScale);applyScene(next);setMultiRotation([0,0,0]);setMultiScale(1);notify(targets.length+' objects transformed around '+multiPivotMode+' pivot · one undo step')}catch(error){notify(error instanceof Error?error.message:'Invalid multi-object transform values')}}
  const multiTransformControls=selectedIds.filter(id=>items.some(item=>item.id===id)).length>1?<section className="transform-draft-editor" aria-label="Multi-object transform"><div className="panel-title">MULTI-OBJECT TRANSFORM · {selectedIds.length}</div><label>GROUP PIVOT<select aria-label="Multi-object pivot" value={multiPivotMode} onChange={event=>setMultiPivotMode(event.target.value as 'median'|'individual')}><option value="median">Median point</option><option value="individual">Individual origins</option></select></label><div className="axis-group"><label>ROTATION · DEGREES</label><div className="axis-fields">{multiRotation.map((value,index)=><label key={index}><span>{'XYZ'[index]}</span><input aria-label={'Multi rotation '+'XYZ'[index]} type="number" value={value} step="1" onChange={event=>setMultiRotation(current=>current.map((entry,i)=>i===index?(Number.isFinite(Number(event.target.value))?Number(event.target.value):entry):entry) as [number,number,number])}/></label>)}</div></div><label>UNIFORM SCALE<input aria-label="Multi-object scale" type="number" min="0.001" max="1000" step="0.1" value={multiScale} onChange={event=>setMultiScale(Number(event.target.value))}/></label><button type="button" className="transform-apply" onClick={applyMultiTransform}>Apply to {selectedIds.length} objects</button><small>Median moves and rotates the group around its center. Individual origins keep each object's position while rotating and scaling around its own origin. One undo step restores the full selection.</small></section>:null
  function snapSelectedToGeometry(){
    if(!active)return
    try{
      let nearest:[number,number,number]|null=null
      let nearestDistance=Infinity
      const origin=new THREE.Vector3(...active.position)
      for(const target of items){
        if(!target.visible||target.id===active.id||target.kind==='reference')continue
        const mesh=target.meshData?evaluateMeshModifiers(target.meshData,target.modifiers??[]):createEditableMesh(target)
        const candidate=findNearestGeometryPoint(active.position,mesh,target,geometrySnapTarget)
        if(!candidate)continue
        const distance=new THREE.Vector3(...candidate).distanceToSquared(origin)
        if(distance<nearestDistance){nearestDistance=distance;nearest=candidate}
      }
      if(!nearest){notify('No hay geometría de referencia visible para ajustar');return}
      applyScene(items.map(item=>item.id===active.id?{...item,position:nearest!}:item))
      notify('Origen ajustado a la superficie '+geometrySnapTarget)
    }catch(error){notify(error instanceof Error?error.message:'No se pudo ajustar a la geometría')}
  }
  const updateAxis=(key:'position'|'rotation'|'scale',axis:number,value:number)=>{if(!active||!Number.isFinite(value))return;const next=[...active[key]] as [number,number,number];next[axis]=key==='rotation'?THREE.MathUtils.degToRad(value):value;update(key,next)}
  const save=async()=>{
    const projectDocument=createProjectDocument(items,projectName,projectCreatedAt.current)
    projectDocument.updatedAt=new Date().toISOString()
    let indexedDbSaved=false
    try{
      await saveProjectDocument(projectDocument)
      indexedDbSaved=true
      setStorageMode('indexeddb')
    }catch{
      setStorageMode('legacy')
    }
    if(indexedDbSaved){
      try{
        await saveRecoverySnapshot(projectDocument,'manual')
        lastRecoveryAt.current=Date.now()
      }catch{}
    }
    try{
      localStorage.setItem('riw3d-scene',JSON.stringify(items))
      if(!indexedDbSaved)localStorage.setItem('riw3d-project-fallback',JSON.stringify(projectDocument))
      setSaved(true)
      notify(indexedDbSaved?'Proyecto y punto de recuperación guardados':'Guardado de compatibilidad local · IndexedDB no disponible')
    }catch{
      setSaved(indexedDbSaved)
      notify(indexedDbSaved?'Proyecto guardado en IndexedDB':'No hay espacio disponible para guardar el proyecto')
    }
  }
  const remove=()=>{if(!active)return;applyScene(items.filter(x=>x.id!==active.id));setSelected(null);notify('Objeto eliminado')}
  useEffect(()=>{
    type McpCommandDetail={id:string;method?:string;params?:Record<string,unknown>;respond:(result:unknown,error?:string)=>void}
    const handleMcpCommand=async(event:Event)=>{
      const detail=(event as CustomEvent<McpCommandDetail>).detail
      if(!detail||typeof detail.respond!=='function')return
      const params=detail.params??{}
      const findObject=(id:unknown)=>typeof id==='string'?items.find(item=>item.id===id):undefined
      const validVector=(value:unknown):value is [number,number,number]=>Array.isArray(value)&&value.length===3&&value.every(part=>typeof part==='number'&&Number.isFinite(part)&&Math.abs(part)<=100000)
      try{
        if(detail.method==='scene.create'){
          const kind=params.kind
          if(!['box','sphere','cylinder','cone','torus','plane'].includes(String(kind)))throw new Error('Unsupported primitive kind')
          const name=String(kind).charAt(0).toUpperCase()+String(kind).slice(1)
          const item:Item={id:uid(),name,kind:String(kind),position:[items.length%3-1,.55,Math.floor(items.length/3)],rotation:[0,0,0],scale:[1,1,1],color:'#a8b6aa',visible:true,collection:'Scene'}
          applyScene([...items,item]);setSelected(item.id);setShowCreate(false);setMobileTab('settings');notify(name+' creado por MCP');detail.respond({success:true,object:item});return
        }
        if(detail.method==='project.save'){
        const serialized=JSON.stringify(items)
        localStorage.setItem('riw3d-scene',serialized)
        setSaved(true)
        notify('Proyecto guardado por MCP')
        detail.respond({success:true,storage:'localStorage',projectName,objectCount:items.length,characters:serialized.length})
        return
      }
      if(detail.method==='project.export'){
        detail.respond(exportProject())
        return
      }
      if(detail.method==='project.exportGLB'){
        const result=await exportGLB()
        if(!result.success)throw new Error(result.error||'GLB export failed')
        detail.respond(result)
        return
      }
      if(detail.method==='history.undo'){
        if(historyIndex<=0)throw new Error('Nothing to undo')
        const next=history[historyIndex-1]
        setItems(next);setHistoryIndex(index=>index-1);setOptimizationReport(null)
        notify('Cambio deshecho por MCP')
        detail.respond({success:true,direction:'undo',historyIndex:historyIndex-1,canUndo:historyIndex-1>0,canRedo:true})
        return
      }
      if(detail.method==='history.redo'){
        if(historyIndex>=history.length-1)throw new Error('Nothing to redo')
        const next=history[historyIndex+1]
        setItems(next);setHistoryIndex(index=>index+1);setOptimizationReport(null)
        notify('Cambio restaurado por MCP')
        detail.respond({success:true,direction:'redo',historyIndex:historyIndex+1,canUndo:true,canRedo:historyIndex+1<history.length-1})
        return
      }
      const object=findObject(params.objectId)
        if(!object)throw new Error('Object not found')
        if(detail.method==='scene.rename'){
          if(typeof params.name!=='string'||!params.name.trim()||params.name.trim().length>48)throw new Error('Name must contain 1–48 characters')
          const name=params.name.trim()
          applyScene(items.map(item=>item.id===object.id?{...item,name}:item));notify('Objeto renombrado por MCP');detail.respond({success:true,objectId:object.id,name});return
        }
        if(detail.method==='scene.transform'){
          const patch:Partial<Pick<Item,'position'|'rotation'|'scale'>>={}
          for(const key of ['position','rotation','scale'] as const){
            if(params[key]!==undefined){if(!validVector(params[key]))throw new Error('Invalid '+key+' vector');patch[key]=params[key]}
          }
          if(!Object.keys(patch).length)throw new Error('No transform values supplied')
          applyScene(items.map(item=>item.id===object.id?{...item,...patch}:item));notify('Transformación aplicada por MCP');detail.respond({success:true,objectId:object.id,...patch});return
        }
        if(detail.method==='scene.visibility'){
          if(typeof params.visible!=='boolean')throw new Error('visible must be boolean')
          applyScene(items.map(item=>item.id===object.id?{...item,visible:params.visible as boolean}:item));detail.respond({success:true,objectId:object.id,visible:params.visible});return
        }
        if(detail.method==='scene.duplicate'){
          const copy:Item={...object,id:uid(),name:object.name+' copy',position:[object.position[0]+1,object.position[1],object.position[2]+1],rotation:[...object.rotation],scale:[...object.scale],meshData:object.meshData?structuredClone(object.meshData):undefined,modifiers:object.modifiers?structuredClone(object.modifiers):undefined}
          applyScene([...items,copy]);setSelected(copy.id);notify('Objeto duplicado por MCP');detail.respond({success:true,object:copy});return
        }
        if(detail.method==='scene.delete'){
          if(params.confirm!==true)throw new Error('Deletion requires confirm=true')
          applyScene(items.filter(item=>item.id!==object.id));if(selected===object.id)setSelected(null);notify('Objeto eliminado por MCP');detail.respond({success:true,deletedObjectId:object.id});return
        }
        if(detail.method==='material.set'){
          const patch:Partial<Pick<Item,'color'|'roughness'|'metalness'>>={}
          if(params.color!==undefined){
            if(typeof params.color!=='string'||!/^#[0-9a-fA-F]{6}$/.test(params.color))throw new Error('Material color must be a six-digit hex color')
            patch.color=params.color
          }
          for(const key of ['roughness','metalness'] as const){
            if(params[key]!==undefined){
              if(typeof params[key]!=='number'||!Number.isFinite(params[key])||params[key]<0||params[key]>1)throw new Error(key+' must be between 0 and 1')
              patch[key]=params[key]
            }
          }
          if(!Object.keys(patch).length)throw new Error('No material properties supplied')
          applyScene(items.map(item=>item.id===object.id?{...item,...patch}:item))
          setSelected(object.id);setMobileTab('settings');notify('Material actualizado por MCP')
          detail.respond({success:true,objectId:object.id,...patch});return
        }
        if(detail.method?.startsWith('mesh.')){
          if(object.kind==='reference')throw new Error('Reference images cannot be edited as meshes')
          const mesh=object.meshData??createEditableMesh(object)
          const indexList=(value:unknown,label:string,max:number):number[]=>{
            if(!Array.isArray(value)||value.length<1||value.length>10000||value.some(index=>!Number.isInteger(index)||index<0||index>=max))throw new Error('Invalid '+label+' selection')
            if(new Set(value).size!==value.length)throw new Error('Duplicate '+label+' indices are not allowed')
            return value as number[]
          }
          if(detail.method==='mesh.selectEdgeLoop'||detail.method==='mesh.selectEdgeRing'){
            const edgeIndices=indexList(params.edgeIndices,'edge',mesh.edges.length)
            const selectedEdgeIndices=detail.method==='mesh.selectEdgeLoop'
              ?getEdgeLoopSelection(mesh,edgeIndices)
              :getEdgeRingSelection(mesh,edgeIndices)
            if(!selectedEdgeIndices.length)throw new Error('No valid edge selection could be produced')
            if(!object.meshData)applyScene(items.map(item=>item.id===object.id?{...item,meshData:mesh}:item))
            setSelected(object.id);setMeshEdit(true);setMeshSelection('edge')
            setSelectedFaces([]);setSelectedVertices([]);setSelectedEdges(selectedEdgeIndices);setMobileTab('settings')
            notify((detail.method==='mesh.selectEdgeLoop'?'Edge loop':'Edge ring')+' selected · '+selectedEdgeIndices.length+' edges')
            detail.respond({success:true,objectId:object.id,operation:detail.method,selectedEdgeIndices,selectedEdgeCount:selectedEdgeIndices.length})
            return
          }
          let meshData:MeshData
          let mergedVertices=0
          if(detail.method==='mesh.extrudeFaces'){
            const faceIndices=indexList(params.faceIndices,'face',mesh.faces.length)
            if(typeof params.distance!=='number'||!Number.isFinite(params.distance)||Math.abs(params.distance)>100)throw new Error('Invalid extrusion distance')
            meshData=extrudeFaces(mesh,faceIndices,params.distance)
          }else if(detail.method==='mesh.insetFaces'){
            const faceIndices=indexList(params.faceIndices,'face',mesh.faces.length)
            if(typeof params.amount!=='number'||!Number.isFinite(params.amount)||params.amount<=0||params.amount>10)throw new Error('Invalid inset amount')
            meshData=insetFaces(mesh,faceIndices,params.amount)
          }else if(detail.method==='mesh.bevelFaces'){
            const faceIndices=indexList(params.faceIndices,'face',mesh.faces.length)
            if(typeof params.width!=='number'||!Number.isFinite(params.width)||params.width<=0||params.width>.489||typeof params.depth!=='number'||!Number.isFinite(params.depth)||Math.abs(params.depth)>1000)throw new Error('Invalid bevel parameters')
            meshData=bevelFaces(mesh,faceIndices,params.width,params.depth)
          }else if(detail.method==='mesh.moveVertices'){
            const vertexIndices=indexList(params.vertexIndices,'vertex',mesh.vertices.length)
            if(!validVector(params.delta))throw new Error('Invalid vertex movement delta')
            meshData=moveVertices(mesh,vertexIndices,params.delta)
          }else if(detail.method==='mesh.dissolveCoplanarEdges'){
            const edgeIndices=indexList(params.edgeIndices,'edge',mesh.edges.length)
            const tolerance=params.tolerance===undefined?0.000001:params.tolerance
            if(typeof tolerance!=='number'||!Number.isFinite(tolerance)||tolerance<=0||tolerance>0.01)throw new Error('Dissolve tolerance must be greater than zero and no more than 0.01')
            meshData=dissolveCoplanarEdges(mesh,edgeIndices,tolerance)
          }else if(detail.method==='mesh.fillBoundaryLoop'){
            const edgeIndices=indexList(params.edgeIndices,'edge',mesh.edges.length)
            if(edgeIndices.length<3)throw new Error('Select at least three boundary edges to fill')
            meshData=fillBoundaryLoop(mesh,edgeIndices)
          }else if(detail.method==='mesh.bridgeBoundaryLoops'){
            const edgeIndices=indexList(params.edgeIndices,'edge',mesh.edges.length)
            if(edgeIndices.length<6)throw new Error('Select two boundary loops with at least three edges each')
            meshData=bridgeBoundaryLoops(mesh,edgeIndices)
          }else if(detail.method==='mesh.mergeByDistance'){
            const distance=params.distance===undefined?0.001:params.distance
            if(typeof distance!=='number'||!Number.isFinite(distance)||distance<=0||distance>1)throw new Error('Merge distance must be greater than zero and no more than 1 mesh unit')
            const result=mergeVerticesByDistance(mesh,distance)
            meshData=result.mesh
            mergedVertices=result.mergedVertices
          }else if(detail.method==='mesh.splitEdges'){
            const edgeIndices=indexList(params.edgeIndices,'edge',mesh.edges.length)
            meshData=splitEdges(mesh,edgeIndices)
          }else if(detail.method==='mesh.loopCut'){
            if(!Number.isInteger(params.edgeIndex)||Number(params.edgeIndex)<0||Number(params.edgeIndex)>=mesh.edges.length)throw new Error('Edge index is out of range')
            const factor=params.factor===undefined?.5:params.factor
            if(typeof factor!=='number'||!Number.isFinite(factor)||factor<=.001||factor>=.999)throw new Error('Loop cut factor must be between 0.001 and 0.999')
            meshData=loopCutEdge(mesh,Number(params.edgeIndex),factor)
          }else if(detail.method==='mesh.slideEdges'){
            const edgeIndices=indexList(params.edgeIndices,'edge',mesh.edges.length)
            if(typeof params.amount!=='number'||!Number.isFinite(params.amount)||params.amount===0||Math.abs(params.amount)>1)throw new Error('Edge slide amount must be non-zero and between -1 and 1')
            meshData=slideEdgeLoop(mesh,edgeIndices,params.amount)
          }else if(detail.method==='mesh.setFaceUVs'){
            if(!Number.isInteger(params.faceIndex)||Number(params.faceIndex)<0||Number(params.faceIndex)>=mesh.faces.length)throw new Error('Face index is out of range')
            if(!Array.isArray(params.uvs)||params.uvs.length!==mesh.faces[Number(params.faceIndex)].vertices.length||params.uvs.some((uv:unknown)=>!Array.isArray(uv)||uv.length!==2||uv.some((value:unknown)=>typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>10000)))throw new Error('UV coordinates must be finite bounded pairs matching the face corners')
            meshData=setFaceUVs(mesh,Number(params.faceIndex),params.uvs as Vec2[])
          }else throw new Error('Unsupported mesh command')
          const validation=validateMeshData(meshData)
          if(!validation.valid)throw new Error('Mesh operation rejected: '+validation.errors.slice(0,3).join('; '))
          applyScene(items.map(item=>item.id===object.id?{...item,meshData,modifiers:(item.modifiers??[]).filter(modifier=>modifier.type!=='bevel')}:item))
          setSelected(object.id);setMeshEdit(true);setMobileTab('settings')
          notify('Operación de malla aplicada por MCP')
          detail.respond({success:true,objectId:object.id,operation:detail.method,vertices:meshData.vertices.length,edges:meshData.edges.length,faces:meshData.faces.length,...(detail.method==='mesh.mergeByDistance'?{mergedVertices}: {})})
          return
        }
        throw new Error('Unsupported MCP command')
      }catch(error){detail.respond(null,error instanceof Error?error.message:'MCP command failed')}
    }
    window.addEventListener('riw3d:mcp-command',handleMcpCommand)
    return ()=>window.removeEventListener('riw3d:mcp-command',handleMcpCommand)
  },[items,selected,historyIndex,history,projectName])
  const addArrayModifier=()=>{if(!active||active.kind==='reference')return;const modifiers=active.modifiers??[];if(modifiers.some(modifier=>modifier.type==='array')){notify('Este objeto ya tiene un Array modifier');return}update('modifiers',[...modifiers,{id:uid(),type:'array',enabled:true,count:3,axis:'x',offset:1.5}])}
  const addMirrorModifier=()=>{if(!active||active.kind==='reference')return;const modifiers=active.modifiers??[];if(modifiers.some(modifier=>modifier.type==='mirror')){notify('Este objeto ya tiene un Mirror modifier');return}try{const meshData=createEditableMesh(active);applyScene(items.map(item=>item.id===active.id?{...item,meshData,modifiers:[...modifiers,{id:uid(),type:'mirror',enabled:true,axis:'x',merge:true,mergeDistance:.001}]}:item));notify('Mirror modifier añadido')}catch(error){notify(error instanceof Error?error.message:'No se pudo añadir Mirror')}}
  const addSubdivisionModifier=()=>{if(!active||active.kind==='reference')return;const modifiers=active.modifiers??[];if(modifiers.some(modifier=>modifier.type==='subdivision')){notify('Este objeto ya tiene Subdivision');return}try{evaluateMeshModifiers(createEditableMesh(active),[{id:'subdivision-check',type:'subdivision',enabled:true,levels:1}]);update('modifiers',[...modifiers,{id:uid(),type:'subdivision',enabled:true,levels:1}])}catch(error){notify(error instanceof Error?error.message:'No se pudo añadir Subdivision')}}
  const addBevelModifier=()=>{if(!active?.meshData||selectedFaces.length===0){notify('Selecciona una o más caras para añadir Bevel');return}const modifiers=active.modifiers??[];if(modifiers.some(modifier=>modifier.type==='bevel')){notify('Este objeto ya tiene un Bevel modifier');return}try{bevelFaces(active.meshData,selectedFaces,.15,.08);update('modifiers',[...modifiers,{id:uid(),type:'bevel',enabled:true,faces:[...selectedFaces],width:.15,depth:.08}])}catch(error){notify(error instanceof Error?error.message:'No se pudo añadir Bevel')}}
  const addSolidifyModifier=()=>{if(!active||active.kind==='reference')return;const modifiers=active.modifiers??[];if(modifiers.some(modifier=>modifier.type==='solidify')){notify('Este objeto ya tiene Solidify');return}try{const meshData=createEditableMesh(active);evaluateMeshModifiers(meshData,[{id:'solidify-check',type:'solidify',enabled:true,thickness:.2,offset:0,rim:true}]);applyScene(items.map(item=>item.id===active.id?{...item,meshData,modifiers:[...modifiers,{id:uid(),type:'solidify',enabled:true,thickness:.2,offset:0,rim:true}]}:item));notify('Solidify modifier añadido')}catch(error){notify(error instanceof Error?error.message:'No se pudo añadir Solidify')}}
  const updateArrayModifier=(id:string,patch:Partial<ObjectModifier>)=>{if(!active)return;applyScene(items.map(item=>item.id===active.id?{...item,modifiers:(item.modifiers??[]).map(modifier=>modifier.id===id?({...modifier,...patch} as ObjectModifier):modifier)}:item))}
  const removeModifier=(id:string)=>{if(!active)return;applyScene(items.map(item=>item.id===active.id?{...item,modifiers:(item.modifiers??[]).filter(modifier=>modifier.id!==id)}:item));notify('Modifier eliminado')}
  const moveModifier=(id:string,direction:-1|1)=>{if(!active)return;const current=active.modifiers??[];const next=moveModifierInStack(current,id,direction);if(next===current)return;applyScene(items.map(item=>item.id===active.id?{...item,modifiers:next}:item))}
  const modifierControls=<div className="modifier-stack"><div className="panel-title">MODIFIERS <span>{active?.modifiers?.length??0}</span></div><div className="modifier-add-row"><button className="add-modifier-btn" onClick={addArrayModifier} disabled={!active||active.kind==='reference'||(active.modifiers??[]).some(modifier=>modifier.type==='array')}><Plus size={13}/> Add Array</button><button className="add-modifier-btn" onClick={addMirrorModifier} disabled={!active||active.kind==='reference'||(active.modifiers??[]).some(modifier=>modifier.type==='mirror')}><Plus size={13}/> Add Mirror</button><button className="add-modifier-btn" onClick={addSubdivisionModifier} disabled={!active||active.kind==='reference'||(active.modifiers??[]).some(modifier=>modifier.type==='subdivision')}><Plus size={13}/> Add Subdivision</button><button className="add-modifier-btn" onClick={addBevelModifier} disabled={!active?.meshData||selectedFaces.length===0||(active.modifiers??[]).some(modifier=>modifier.type==='bevel')}><Plus size={13}/> Add Bevel</button><button className="add-modifier-btn" onClick={addSolidifyModifier} disabled={!active||active.kind==='reference'||(active.modifiers??[]).some(modifier=>modifier.type==='solidify')}><Plus size={13}/> Add Solidify</button></div>{(active?.modifiers??[]).map((modifier,index)=><div className="modifier-card" key={modifier.id}><div className="modifier-card-head"><b>{modifier.type.toUpperCase()}</b><div className="modifier-order-controls"><button aria-label={'Move '+modifier.type+' modifier up'} disabled={index===0} onClick={()=>moveModifier(modifier.id,-1)}>↑</button><button aria-label={'Move '+modifier.type+' modifier down'} disabled={index===(active?.modifiers?.length??0)-1} onClick={()=>moveModifier(modifier.id,1)}>↓</button></div><label><input type="checkbox" checked={modifier.enabled} onChange={e=>updateArrayModifier(modifier.id,{enabled:e.target.checked})}/> Enabled</label><button aria-label={'Remove '+modifier.type+' modifier'} onClick={()=>removeModifier(modifier.id)}><X size={13}/></button></div>{modifier.type==='array'?<><label>COUNT<input aria-label="Array count" type="number" min="1" max="100" step="1" value={modifier.count} onChange={e=>updateArrayModifier(modifier.id,{count:Math.max(1,Math.min(100,Math.round(Number(e.target.value)||1)))})}/></label><label>AXIS<select aria-label="Array axis" value={modifier.axis} onChange={e=>updateArrayModifier(modifier.id,{axis:e.target.value as 'x'|'y'|'z'})}><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select></label><label>OFFSET<input aria-label="Array offset" type="number" min="-1000" max="1000" step="0.1" value={modifier.offset} onChange={e=>updateArrayModifier(modifier.id,{offset:Number(e.target.value)})}/></label></>:modifier.type==='mirror'?<><label>AXIS<select aria-label="Mirror axis" value={modifier.axis} onChange={e=>updateArrayModifier(modifier.id,{axis:e.target.value as 'x'|'y'|'z'})}><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select></label><label className="modifier-toggle"><input type="checkbox" checked={modifier.merge} onChange={e=>updateArrayModifier(modifier.id,{merge:e.target.checked})}/> Merge seam</label><label>MERGE DISTANCE<input aria-label="Mirror merge distance" type="number" min="0" max="1" step="0.001" value={modifier.mergeDistance} onChange={e=>updateArrayModifier(modifier.id,{mergeDistance:Number(e.target.value)})}/></label></>:modifier.type==='subdivision'?<><label>LEVELS<input aria-label="Subdivision levels" type="number" min="1" max="3" step="1" value={modifier.levels} onChange={e=>updateArrayModifier(modifier.id,{levels:Math.max(1,Math.min(3,Math.round(Number(e.target.value)||1)))})}/></label><small className="modifier-face-summary">CATMULL–CLARK · UV SEAMS PRESERVED</small></>:modifier.type==='solidify'?<><label>THICKNESS<input aria-label="Solidify thickness" type="number" min="0.001" max="100" step="0.01" value={modifier.thickness} onChange={e=>updateArrayModifier(modifier.id,{thickness:Number(e.target.value)})}/></label><label>OFFSET<input aria-label="Solidify offset" type="number" min="-1" max="1" step="0.1" value={modifier.offset} onChange={e=>updateArrayModifier(modifier.id,{offset:Number(e.target.value)})}/></label><label className="modifier-toggle"><input aria-label="Solidify rim" type="checkbox" checked={modifier.rim} onChange={e=>updateArrayModifier(modifier.id,{rim:e.target.checked})}/> Fill boundary rims</label><small className="modifier-face-summary">DOUBLE SHELL · UV / MATERIALS PRESERVED</small></>:<><div className="modifier-face-summary">FACES · {modifier.faces.length}</div><label>WIDTH<input aria-label="Bevel width" type="number" min="0.001" max="0.489" step="0.01" value={modifier.width} onChange={e=>updateArrayModifier(modifier.id,{width:Number(e.target.value)})}/></label><label>DEPTH<input aria-label="Bevel depth" type="number" min="-100" max="100" step="0.01" value={modifier.depth} onChange={e=>updateArrayModifier(modifier.id,{depth:Number(e.target.value)})}/></label></>}</div>)}</div>
  const moveSelectedToCollection=()=>{const name=newCollectionName.trim().slice(0,48);if(!active){notify('Selecciona un objeto primero');return}if(!name){notify('Escribe un nombre de colección');return}applyScene(items.map(item=>item.id===active.id?{...item,collection:name}:item));setNewCollectionName('');notify('Movido a '+name)}
  const duplicate=()=>{if(!active)return;const count=Math.max(1,Math.min(10,duplicateCount)),offsets:[number,number,number]=[duplicateOffset,duplicateOffsetY,duplicateOffsetZ];if(offsets.some(value=>!Number.isFinite(value)||Math.abs(value)>100))return;const copies=Array.from({length:count},(_,index)=>{const number=index+1;return {...active,id:uid(),name:active.name+' copy'+(count>1?' '+number:''),position:[active.position[0]+offsets[0]*number,active.position[1]+offsets[1]*number,active.position[2]+offsets[2]*number] as [number,number,number],rotation:[...active.rotation] as [number,number,number],scale:[...active.scale] as [number,number,number]}});applyScene([...items,...copies]);setSelected(copies[copies.length-1].id);notify(copies.length+' object'+(copies.length===1?'':'s')+' duplicated with world XYZ offset')}
  const rename=(name:string)=>{if(!active||!name.trim())return;applyScene(items.map(x=>x.id===active.id?{...x,name:name.trim().slice(0,48)}:x));setRenaming(false)}
  const exportProject=()=>{const data={format:'riw3d-project',version:1,name:projectName,createdAt:new Date().toISOString(),objects:items};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const filename=(projectName.toLowerCase().replace(/[^a-z0-9]+/g,'-')||'riw-project')+'.riw3d.json';const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);notify('Proyecto descargado');return {success:true,format:'riw3d-project',filename,objectCount:items.length}}
  const importProject=(file?:File)=>{
    if(!file)return
    if(file.size>15*1024*1024){notify('El proyecto supera el límite de 15 MB');return}
    const reader=new FileReader()
    reader.onload=()=>{
      try{
        const raw=JSON.parse(String(reader.result))
        const objects=raw.objects
        if(!Array.isArray(objects)||objects.length>10000)throw new Error('invalid')
        const ids=new Set<string>()
        const vector=(value:unknown):value is [number,number,number]=>Array.isArray(value)&&value.length===3&&value.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=100000)
        const valid=objects.every((item:any)=>{
          if(!item||typeof item.id!=='string'||!item.id||ids.has(item.id)||typeof item.name!=='string'||!item.name)return false
          const supportedKind=['box','sphere','cylinder','cone','torus','plane'].includes(item.kind)||(item.kind==='mesh'&&item.meshData!==undefined)||(item.kind==='reference'&&typeof item.imageData==='string'&&item.imageData.length<=3*1024*1024&&/^data:image\/(png|jpeg|webp|gif);base64,/.test(item.imageData))
          if(!supportedKind||!vector(item.position)||!vector(item.rotation)||!vector(item.scale))return false
          if(typeof item.color!=='string'||!/^#[0-9a-fA-F]{6}$/.test(item.color)||typeof item.visible!=='boolean')return false
          if(item.roughness!==undefined&&(typeof item.roughness!=='number'||item.roughness<0||item.roughness>1))return false
          if(item.metalness!==undefined&&(typeof item.metalness!=='number'||item.metalness<0||item.metalness>1))return false
          if(item.materials!==undefined){if(!Array.isArray(item.materials)||item.materials.length<1||item.materials.length>32)return false;for(const slot of item.materials){if(!slot||typeof slot.name!=='string'||!slot.name.trim()||slot.name.length>48||typeof slot.color!=='string'||!/^#[0-9a-fA-F]{6}$/.test(slot.color)||typeof slot.roughness!=='number'||!Number.isFinite(slot.roughness)||slot.roughness<0||slot.roughness>1||typeof slot.metalness!=='number'||!Number.isFinite(slot.metalness)||slot.metalness<0||slot.metalness>1)return false;for(const [dataKey,nameKey] of [['mapData','mapName'],['roughnessMapData','roughnessMapName'],['metalnessMapData','metalnessMapName'],['normalMapData','normalMapName'],['aoMapData','aoMapName']] as const){const data=slot[dataKey],name=slot[nameKey];if(data!==undefined&&(typeof data!=='string'||data.length>3*1024*1024||!/^data:image\/(png|jpeg|webp);base64,/.test(data)))return false;if(name!==undefined&&(typeof name!=='string'||name.length>80))return false}}}
          if(item.meshData!==undefined&&!validateMeshData(item.meshData).valid)return false
          if(item.modifiers!==undefined){if(!Array.isArray(item.modifiers))return false;try{evaluateModifierOffsets(item.modifiers);if(item.modifiers.some((modifier:any)=>modifier.type==='bevel')&&!item.meshData)return false;if(item.meshData)evaluateMeshModifiers(item.meshData,item.modifiers)}catch{return false}}
          if(item.collection!==undefined&&(typeof item.collection!=='string'||!item.collection.trim()||item.collection.length>48))return false
          ids.add(item.id)
          return true
        })
        if(!valid)throw new Error('invalid')
        if(objects.reduce((sum:number,item:any)=>sum+(typeof item.imageData==='string'?item.imageData.length:0)+(Array.isArray(item.materials)?item.materials.reduce((total:number,slot:any)=>total+['mapData','roughnessMapData','metalnessMapData','normalMapData','aoMapData'].reduce((sum,key)=>sum+(typeof slot[key]==='string'?slot[key].length:0),0),0):0),0)>3.5*1024*1024)throw new Error('image and texture storage limit')
        applyScene(objects.map((item:any)=>({...item,collection:item.collection||'Scene'})))
        setSelected(objects[0]?.id||null)
        setProjectName(typeof raw.name==='string'?raw.name.slice(0,64):'Imported project')
        notify('Proyecto abierto correctamente')
      }catch{notify('Archivo RIW no válido')}
    }
    reader.readAsText(file)
  }
  const exportGLB=async()=>{
    try{
      const scene=new THREE.Scene()
      for(const item of items){
        const referenceMap=item.kind==='reference'&&item.imageData?await new THREE.TextureLoader().loadAsync(item.imageData):null
        if(referenceMap)referenceMap.colorSpace=THREE.SRGBColorSpace
        const aspect=referenceMap?.image?.width&&referenceMap?.image?.height?referenceMap.image.width/referenceMap.image.height:4/3
        const geometry=(()=>{
          if(item.meshData){
            const evaluatedMeshData=evaluateMeshModifiers(item.meshData,item.modifiers??[])
            const buffers=triangulateMesh(evaluatedMeshData)
            const result=new THREE.BufferGeometry()
            result.setAttribute('position',new THREE.Float32BufferAttribute(buffers.positions,3))
            result.setAttribute('uv',new THREE.Float32BufferAttribute(buffers.uvs,2))
            result.setAttribute('uv2',new THREE.Float32BufferAttribute(buffers.uv2s,2))
            result.setAttribute('uv1',new THREE.Float32BufferAttribute(buffers.uv2s,2))
            applyMaterialGroups(result,buffers.faceIds,evaluatedMeshData,item.materials?.length??1)
            result.computeVertexNormals()
            return result
          }
          return item.kind==='reference'?new THREE.PlaneGeometry(2,2/aspect):item.kind==='sphere'?new THREE.SphereGeometry(.65,32,24):item.kind==='cylinder'?new THREE.CylinderGeometry(.55,.55,1.2,32):item.kind==='cone'?new THREE.ConeGeometry(.65,1.3,32):item.kind==='torus'?new THREE.TorusGeometry(.55,.18,16,48):new THREE.BoxGeometry(item.kind==='plane'?2:1,item.kind==='plane'?.04:1,item.kind==='plane'?2:1)
        })()
        ensureSecondUv(geometry)
        const material=referenceMap?new THREE.MeshBasicMaterial({map:referenceMap,side:THREE.DoubleSide}):await (async()=>{const slots=item.materials?.length?item.materials:[{name:'Material 1',color:item.color,roughness:item.roughness??.62,metalness:item.metalness??.12}];const materials=await Promise.all(slots.map(async slot=>{const loader=new THREE.TextureLoader();const [map,roughnessMap,metalnessMap,normalMap,aoMap]=await Promise.all([slot.mapData?loader.loadAsync(slot.mapData):null,slot.roughnessMapData?loader.loadAsync(slot.roughnessMapData):null,slot.metalnessMapData?loader.loadAsync(slot.metalnessMapData):null,slot.normalMapData?loader.loadAsync(slot.normalMapData):null,slot.aoMapData?loader.loadAsync(slot.aoMapData):null]);if(map)map.colorSpace=THREE.SRGBColorSpace;for(const dataMap of [roughnessMap,metalnessMap,normalMap,aoMap])if(dataMap)dataMap.colorSpace=THREE.NoColorSpace;return new THREE.MeshStandardMaterial({name:slot.name,color:slot.color,roughness:slot.roughness,metalness:slot.metalness,map:map??undefined,roughnessMap:roughnessMap??undefined,metalnessMap:metalnessMap??undefined,normalMap:normalMap??undefined,aoMap:aoMap??undefined})}));return materials.length===1?materials[0]:materials})()
        const group=new THREE.Group()
        group.name=item.name
        group.position.set(...item.position)
        group.rotation.set(...item.rotation)
        group.scale.set(...item.scale)
        group.visible=item.visible
        const offsets=item.kind==='reference'?[[0,0,0] as [number,number,number]]:evaluateModifierOffsets(item.modifiers??[])
        offsets.forEach((offset,index)=>{
          const mesh=new THREE.Mesh(geometry.clone(),Array.isArray(material)?material.map(slot=>slot.clone()):material.clone())
          mesh.name=index===0?item.name:item.name+' '+(index+1)
          mesh.position.set(...offset)
          group.add(mesh)
        })
        scene.add(group)
      }
      const data=await new GLTFExporter().parseAsync(scene,{binary:true})
      const blob=new Blob([data as ArrayBuffer],{type:'model/gltf-binary'})
      const url=URL.createObjectURL(blob)
      const a=document.createElement('a')
      a.href=url
      a.download='riw-model.glb'
      a.click()
      URL.revokeObjectURL(url)
      notify('Modelo GLB exportado')
      return {success:true,format:'model/gltf-binary',filename:'riw-model.glb',objectCount:items.length}
    }catch(error){const message=error instanceof Error?error.message:'No se pudo exportar el modelo';notify(message);return {success:false,error:message}}
  }
  const quickGuide=<section className="workflow-guide">
    <button className="workflow-guide-head" type="button" aria-expanded={showQuickGuide} onClick={()=>setShowQuickGuide(value=>!value)}>
      <span><small>RIW WORKFLOW</small><b>Start modeling</b></span><span className="workflow-guide-toggle">{showQuickGuide?'−':'+'}</span>
    </button>
    {showQuickGuide&&<div className="workflow-guide-body">
      <p>Follow these steps to build your first 3D shape.</p>
      <div className="workflow-step"><span>01</span><div><b>Add an object</b><small>Start with a cube, sphere or another primitive.</small></div><button type="button" onClick={()=>{setShowCreate(true);setMobileTab('create')}}>Open object panel</button></div>
      <div className="workflow-step"><span>02</span><div><b>Edit its geometry</b><small>Convert the object into an editable mesh.</small></div><button type="button" disabled={!active||active.kind==='reference'} onClick={()=>{if(active)startMeshEdit()}}>Edit</button></div>
      <div className="workflow-step"><span>03</span><div><b>Select a face</b><small>Choose Face mode, then tap a polygon in the viewport.</small></div><button type="button" disabled={!active||active.kind==='reference'} onClick={()=>{if(!meshEdit)startMeshEdit();setMeshSelection('face');setSelectedVertices([]);setSelectedEdges([])}}>Polygon mode</button></div>
      <div className="workflow-step"><span>04</span><div><b>Shape the model</b><small>Extrude, inset or bevel the selected face.</small></div><button type="button" disabled={!active?.meshData||selectedFaces.length===0} onClick={extrudeSelected}>Try extrusion</button></div>
      <div className="workflow-tip"><b>Viewport tips</b><span>Drag to orbit · pinch / wheel to zoom · use Front, Side and Top for precise views.</span></div>
    </div>}
  </section>
  return <main className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-mark">R</div><div><b>RIW <span>3D</span></b><small>STUDIO / PREVIEW</small></div></div><div className="project-name"><span className="status-dot"/>{renaming?<input className="project-name-input" value={projectName} autoFocus onChange={e=>setProjectName(e.target.value)} onBlur={()=>setRenaming(false)} onKeyDown={e=>{if(e.key==='Enter')setRenaming(false)}}/>:<button className="project-title-button" onClick={()=>setRenaming(true)}>{projectName}<Pencil size={12}/></button>}<ChevronDown size={14}/></div><span className={'mcp-link '+(mcpConnected?'connected':'')} title="Local MCP bridge"><i/>{mcpConnected?'AI LINKED':'AI OFFLINE'}</span><div className="top-actions"><button className="icon-btn history-btn" onClick={undo} disabled={historyIndex===0} aria-label="Deshacer"><Undo2 size={17}/></button><button className="icon-btn history-btn" onClick={redo} disabled={historyIndex>=history.length-1} aria-label="Rehacer"><Redo2 size={17}/></button><button className="icon-btn" onClick={()=>fileInput.current?.click()} aria-label="Abrir proyecto"><FolderOpen size={17}/></button><button className="icon-btn" onClick={save} aria-label="Guardar"><Save size={17}/></button><button className="icon-btn" onClick={exportGLB} aria-label="Exportar GLB"><Download size={17}/></button><button className="profile">J</button></div><input ref={fileInput} type="file" accept=".json,.riw3d.json,application/json" hidden onChange={e=>{importProject(e.target.files?.[0]);e.currentTarget.value=''}}/><input ref={referenceInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={e=>{addReference(e.target.files?.[0]);e.currentTarget.value=''}}/><input ref={modelInput} type="file" accept=".glb,model/gltf-binary" hidden onChange={e=>{void importGLB(e.target.files?.[0]);e.currentTarget.value=''}}/><input ref={materialTextureInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e=>{const channel=(e.currentTarget.dataset.channel||'baseColor') as MaterialTextureChannel;void addMaterialTexture(e.target.files?.[0],channel);e.currentTarget.value=''}}/></header>
    <section className="workspace">
      <aside className="desktop-rail"><button className={tool==='select'?'active':''} onClick={()=>setTool('select')}><MousePointer2/></button><button className={tool==='translate'?'active':''} onClick={()=>setTool('translate')}><Move3D/></button><button className={tool==='rotate'?'active':''} onClick={()=>setTool('rotate')}><Rotate3D/></button><button className={tool==='scale'?'active':''} onClick={()=>setTool('scale')}><Maximize2/></button><div className="rail-spacer"/><button onClick={()=>setPanel('scene')}><Layers3/></button><button onClick={()=>setPanel('properties')}><SlidersHorizontal/></button></aside>
      <section className="viewport-wrap"><div className="viewport-head"><div><span className="eyebrow">3D VIEWPORT</span><strong>Scene editor</strong></div><div className="viewport-tools"><div className="view-presets"><button className={cameraView==='perspective'?'active':''} onClick={()=>setCameraView('perspective')}>Persp</button><button className={cameraView==='front'?'active':''} onClick={()=>setCameraView('front')}>Front</button><button className={cameraView==='side'?'active':''} onClick={()=>setCameraView('side')}>Side</button><button className={cameraView==='top'?'active':''} onClick={()=>setCameraView('top')}>Top</button></div><button className="mini-btn focus-view-btn" onClick={()=>{if(active)setCameraTarget([...active.position])}} disabled={!active} aria-label="Focus selected">Focus</button><button type="button" className={'mini-btn '+(cursorPlacementMode?'active':'')} aria-label={cursorPlacementMode?'Cancel cursor placement':'Place 3D cursor'} aria-pressed={cursorPlacementMode} disabled={sculptMode||knifeMode} onClick={()=>{setCursorPlacementMode(value=>!value);if(!cursorPlacementMode)notify('Tap a mesh or the ground to place the 3D cursor')}}>{cursorPlacementMode?'Cancel placement':'Place cursor'}</button><span className="live-pill"><i/> LIVE</span><button className="mini-btn" onClick={undo} disabled={historyIndex===0} aria-label="Undo"><Undo2 size={15}/></button><button className="mini-btn" onClick={redo} disabled={historyIndex>=history.length-1} aria-label="Redo"><Redo2 size={15}/></button></div></div><div className="viewport"><Scene items={items} pivotMode={pivotMode} cursorPlacementMode={cursorPlacementMode} onPlaceCursor={position=>{setCursorPosition(position.map(value=>Math.abs(value)<1e-10?0:value) as [number,number,number]);setCursorPlacementMode(false);notify('3D cursor placed')}} selected={selected} setSelected={(id,additive)=>{if(id)handleObjectSelection(id,!!additive);else{setSelected(null);setSelectedIds([])}setSelectedFaces([])}} tool={tool} snapEnabled={snapEnabled} snapStep={snapStep} transformSpace={transformSpace} transformAxes={transformAxes} cursorPosition={cursorPosition} onTransformEnd={commitTransform} meshEdit={meshEdit} selectedFaces={selectedFaces} setSelectedFace={(face,additive)=>setSelectedFaces(current=>face===null?[]:additive?(current.includes(face)?current.filter(value=>value!==face):[...current,face]):[face])} meshSelection={meshSelection} selectedVertices={selectedVertices} selectedEdges={selectedEdges} setSelectedVertex={(vertex,additive)=>setSelectedVertices(current=>toggleIndexSelection(current,vertex,additive))} setSelectedEdge={(edge,additive)=>setSelectedEdges(current=>toggleIndexSelection(current,edge,additive))} cameraView={cameraView} cameraTarget={cameraTarget} onFpsUpdate={setPerformance} quality={viewportQuality} sculptMode={sculptMode&&meshEdit&&meshSelection==='vertex'} sculptRadius={sculptRadius} onSculptStroke={commitSculptStroke} knifeMode={knifeMode&&meshEdit&&meshSelection==='face'} knifePreview={knifePreview} onKnifeStrokeComplete={completeKnifeStroke}/><button className="fps-counter" type="button" aria-label={'Viewport performance '+performance.fps+' FPS'} aria-expanded={showPerformance} onClick={()=>setShowPerformance(value=>!value)}><span className="fps-dot"/>FPS <b>{performance.fps||'—'}</b><span className="fps-more">{showPerformance?'−':'+'}</span></button>{showPerformance&&<div className="performance-panel" aria-label="Performance diagnostics"><b>RENDER DIAGNOSTICS</b><span>Draw calls <strong>{performance.calls}</strong></span><span>Triangles <strong>{performance.triangles.toLocaleString()}</strong></span><span>Geometries <strong>{performance.geometries}</strong></span><span>Textures <strong>{performance.textures}</strong></span><small>Live renderer counters · not VRAM usage</small><b className="quality-heading">VIEWPORT QUALITY</b><div className="quality-options" role="group" aria-label="Viewport quality">{([{id:'performance',label:'FPS'},{id:'balanced',label:'Balanced'},{id:'quality',label:'Quality'}] as const).map(option=><button key={option.id} type="button" aria-pressed={viewportQuality===option.id} className={viewportQuality===option.id?'active':''} onClick={()=>setViewportQuality(option.id)}>{option.label}</button>)}</div><small>{viewportQuality==='performance'?'Lower pixel density · shadows off':viewportQuality==='quality'?'Higher pixel density · shadows on':'Balanced pixel density · shadows on'}</small><b className="quality-heading">SCENE ANALYSIS</b><span>Objects <strong>{sceneAnalysis.objects}</strong></span><span>Visible <strong>{sceneAnalysis.visible}</strong></span><span>Hidden <strong>{sceneAnalysis.hidden}</strong></span><span>Est. triangles <strong>{sceneAnalysis.estimatedTriangles.toLocaleString()}</strong></span><small>Estimated from mesh data and primitive types; not a GPU measurement.</small><div className="scene-health" role="status"><b>{sceneAnalysis.warnings.length?'OPTIMIZATION SUGGESTIONS':'SCENE LOOKS LIGHT'}</b>{sceneAnalysis.warnings.length?sceneAnalysis.warnings.map(warning=><p key={warning}>{warning}</p>):<p>No scene complexity warnings detected.</p>}</div><b className="quality-heading">HEAVIEST VISIBLE OBJECTS</b>{heaviestObjects.length?<div className="complexity-list">{heaviestObjects.map((object,index)=><button type="button" className={'complexity-row '+(optimizationPlan?.id===object.id?'selected':'')} key={object.id} onClick={()=>{setSelected(object.id);setOptimizationReport(null);setOptimizationPlan({id:object.id,reduction:50})}}><span className="complexity-rank">{index+1}</span><span className="complexity-name"><strong>{object.name}</strong><small>{object.modifiers} active modifiers · {object.kind}</small></span><strong className="complexity-triangles">{object.triangles.toLocaleString()} tris</strong></button>)}</div>:<small>No visible objects to analyze.</small>}<small>Ranking is an estimate from editable mesh data and supported primitive types; it does not measure GPU time or memory.</small>{optimizationPlan&&items.find(item=>item.id===optimizationPlan.id)&&(()=>{const target=items.find(item=>item.id===optimizationPlan.id)!;const original=estimateItemTriangles(target);const proposed=Math.ceil(original*(1-optimizationPlan.reduction/100));return <div className="optimization-preview"><b>OPTIMIZATION PLAN · PREVIEW</b><strong className="optimization-object-name">{target.name}</strong><div className="optimization-ratios">{([25,50,75] as const).map(value=><button type="button" key={value} className={optimizationPlan.reduction===value?'active':''} aria-pressed={optimizationPlan.reduction===value} onClick={()=>setOptimizationPlan({id:target.id,reduction:value})}>{value}% less</button>)}</div><div className="optimization-metrics"><span>Original estimate<strong>{original.toLocaleString()}</strong></span><span>Target budget<strong>{proposed.toLocaleString()}</strong></span><span>Potential reduction<strong>{(original-proposed).toLocaleString()}</strong></span></div><button type="button" className="optimization-apply" onClick={()=>applySafeOptimization(target.id)}>Optimize geometry</button><small>Merges compatible coplanar triangles and removes redundant collinear corners. UV seams, material boundaries and curved surfaces are protected. This applies the evaluated base mesh and clears modifiers on this object; Undo restores the full previous state.</small></div>})()}</div>}{optimizationReport&&<div className="optimization-report" role="status"><b>LAST OPTIMIZATION REPORT</b><strong>{optimizationReport.name}</strong><div><span>Vertices<strong>{optimizationReport.verticesBefore.toLocaleString()} → {optimizationReport.verticesAfter.toLocaleString()}</strong></span><span>Polygon faces<strong>{optimizationReport.facesBefore.toLocaleString()} → {optimizationReport.facesAfter.toLocaleString()}</strong></span><span>Triangulated triangles<strong>{optimizationReport.trianglesBefore.toLocaleString()} → {optimizationReport.trianglesAfter.toLocaleString()}</strong></span><span>Triangle reduction<strong>{optimizationReport.reductionPercent}%</strong></span><span>Elapsed<strong>{optimizationReport.elapsedMs.toFixed(2)} ms</strong></span></div><small>Counts are computed from mesh topology. Elapsed time covers the local optimization operation, not GPU rendering.</small></div>}<div className="view-cube"><span>TOP</span><b>Y</b><small>X&nbsp; Z</small></div><div className="viewport-hint"><MousePointer2 size={13}/> Arrastra para orbitar · Pellizca para zoom</div><div className="viewport-count">{items.length} OBJECTS</div></div><div className="viewport-footer"><span><i className="green-dot"/> {saved?(storageMode==='indexeddb'?'Saved · IndexedDB':'Saved · Local fallback'):'Unsaved changes'}</span><span>Perspective&nbsp; · &nbsp;1.0x</span></div></section>
      <aside className="side-panel"><div className="panel-tabs"><button className={panel==='scene'?'chosen':''} onClick={()=>setPanel('scene')}><Layers3 size={15}/> Scene</button><button className={panel==='properties'?'chosen':''} onClick={()=>setPanel('properties')}><Settings2 size={15}/> Properties</button></div>
        {panel==='scene'?<div className="scene-list"><div className="panel-title">OUTLINER <span>{items.length}</span></div><div className="collection-create"><input aria-label="New collection name" value={newCollectionName} onChange={e=>setNewCollectionName(e.target.value)} placeholder="New collection name" maxLength={48}/><button disabled={!active||!newCollectionName.trim()} onClick={moveSelectedToCollection}>Move selected</button></div>{collectionNames.map(collection=><div className="collection-group" key={collection}><div className="collection-header"><FolderOpen size={13}/><b>{collection}</b><span>{items.filter(item=>(item.collection||'Scene')===collection).length}</span></div>{items.filter(item=>(item.collection||'Scene')===collection).map(it=><div className={'scene-row '+(selectedIds.includes(it.id)?'selected':'')} key={it.id}><button aria-pressed={selectedIds.includes(it.id)} onClick={event=>handleObjectSelection(it.id,event.shiftKey)}><Cuboid size={15}/>{it.name}</button><button className="visibility" onClick={()=>applyScene(items.map(x=>x.id===it.id?{...x,visible:!x.visible}:x))}>{it.visible?<Eye size={14}/>:<EyeOff size={14}/>}</button></div>)}</div>)}</div>:<div className="properties">{quickGuide}<div className="panel-title">OBJECT / TRANSFORM</div>{meshTools}{modifierControls}{active?<><div className="selected-object"><Cuboid size={17}/>{renamingObject?<input className="object-rename-input" defaultValue={active.name} autoFocus onBlur={e=>rename(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')rename((e.target as HTMLInputElement).value);if(e.key==='Escape')setRenamingObject(false)}}/>:<b>{active.name}</b>}<button className="rename-object-btn" onClick={()=>setRenamingObject(true)} aria-label="Rename object"><Pencil size={13}/></button><span>{active.kind==='reference'?'Reference · '+(active.referenceView??'front').toUpperCase():'Mesh'}</span></div><div className="collection-field"><label>COLLECTION</label><select aria-label="Object collection" value={active.collection||'Scene'} onChange={e=>applyScene(items.map(item=>item.id===active.id?{...item,collection:e.target.value}:item))}>{collectionNames.map(name=><option key={name} value={name}>{name}</option>)}</select></div><div className="transform-options" aria-label="Transform orientation and axis constraints"><div className="transform-option-row"><span>ORIENTATION</span><div role="group" aria-label="Transform orientation"><button type="button" className={transformSpace==='world'?'active':''} aria-pressed={transformSpace==='world'} onClick={()=>setTransformSpace('world')}>Global</button><button type="button" className={transformSpace==='local'?'active':''} aria-pressed={transformSpace==='local'} onClick={()=>setTransformSpace('local')}>Local</button></div></div><div className="transform-option-row"><span>AXIS CONSTRAINTS</span><div role="group" aria-label="Transform axis constraints">{(['X','Y','Z'] as const).map((axis,index)=><button type="button" key={axis} className={transformAxes[index]?'active':''} aria-label={'Constrain '+axis+' axis'} aria-pressed={transformAxes[index]} onClick={()=>setTransformAxes(current=>current.map((value,i)=>i===index?(current.filter(Boolean).length===1&&value?true:!value):value) as [boolean,boolean,boolean])}>{axis}</button>)}</div></div><small>Axis buttons control which gizmo handles are available. At least one axis remains enabled.</small></div>{multiTransformControls}<NumericTransformDraft item={active} pivotMode={pivotMode} setPivotMode={setPivotMode} cursorPosition={cursorPosition} setCursorPosition={setCursorPosition} onApply={transform=>{applyScene(items.map(item=>item.id===active.id?{...item,...transform}:item));notify('Numeric transform applied')}}/><div className="panel-title material-title">MATERIAL</div><label className="color-field"><span>Base color</span><input type="color" value={active.color} onChange={e=>update('color',e.target.value)}/><code>{active.color.toUpperCase()}</code></label>{materialControls}<div className="duplicate-options"><label>Copies<input aria-label="Duplicate count" type="number" min="1" max="10" step="1" value={duplicateCount} onChange={event=>setDuplicateCount(Math.max(1,Math.min(10,Math.floor(Number(event.target.value)||1))))}/></label><label>World X<input aria-label="Duplicate offset" type="number" min="-100" max="100" step="0.1" value={duplicateOffset} onChange={event=>setDuplicateOffset(Math.max(-100,Math.min(100,Number(event.target.value)||0)))}/></label><label>World Y<input aria-label="Duplicate offset Y" type="number" min="-100" max="100" step="0.1" value={duplicateOffsetY} onChange={event=>setDuplicateOffsetY(Math.max(-100,Math.min(100,Number(event.target.value)||0)))}/></label><label>World Z<input aria-label="Duplicate offset Z" type="number" min="-100" max="100" step="0.1" value={duplicateOffsetZ} onChange={event=>setDuplicateOffsetZ(Math.max(-100,Math.min(100,Number(event.target.value)||0)))}/></label></div><button className="duplicate-btn" onClick={duplicate}><Copy size={15}/> Duplicate {duplicateCount>1?duplicateCount+' objects':'object'}</button><button className="delete-btn" onClick={remove}><Trash2 size={15}/> Delete object</button></>:<div className="empty-state">Selecciona un objeto para editar sus propiedades.</div>}</div>}
      </aside>
    </section>
    <footer className="bottom-bar"><button onClick={()=>setMobileTab('scene')} className={mobileTab==='scene'?'current':''}><Layers3/><span>Scene</span></button><button onClick={()=>{setShowCreate(true);setMobileTab('create')}} className="add-main"><Plus/><span>Create</span></button><button onClick={()=>setMobileTab('settings')} className={mobileTab==='settings'?'current':''}><SlidersHorizontal/><span>Tools</span></button><button onClick={exportProject}><FileJson/><span>Project</span></button></footer>
    {mobileTab!=='create'&&<div className="mobile-panel"><div className="mobile-panel-head"><b>{mobileTab==='scene'?'Scene hierarchy':'Object properties'}</b><div className="mobile-panel-actions">{mobileTab==='scene'&&<><button className="mini-btn" onClick={()=>fileInput.current?.click()} aria-label="Open project"><FolderOpen size={15}/></button><button className="mini-btn" onClick={exportProject} aria-label="Save project"><FileJson size={15}/></button></>}{mobileTab==='settings'&&<button className="mini-btn" onClick={exportGLB} aria-label="Exportar GLB"><Download size={15}/></button>}<button className="icon-btn" onClick={()=>setMobileTab('create')}><X size={17}/></button></div></div>{mobileTab==='scene'?<div className="mobile-scene-list"><div className="collection-create"><input aria-label="New collection name" value={newCollectionName} onChange={e=>setNewCollectionName(e.target.value)} placeholder="New collection name" maxLength={48}/><button disabled={!active||!newCollectionName.trim()} onClick={moveSelectedToCollection}>Move selected</button></div>{collectionNames.map(collection=><div className="collection-group" key={collection}><div className="collection-header"><FolderOpen size={13}/><b>{collection}</b><span>{items.filter(item=>(item.collection||'Scene')===collection).length}</span></div>{items.filter(item=>(item.collection||'Scene')===collection).map(it=><div className={'scene-row '+(selectedIds.includes(it.id)?'selected':'')} key={it.id}><button aria-pressed={selectedIds.includes(it.id)} onClick={event=>{handleObjectSelection(it.id,event.shiftKey);setMobileTab('settings')}}><Cuboid size={15}/>{it.name}</button><button className="visibility" onClick={()=>setItems(v=>v.map(x=>x.id===it.id?{...x,visible:!x.visible}:x))}>{it.visible?<Eye size={14}/>:<EyeOff size={14}/>}</button></div>)}</div>)}</div>:<>{mobileTools}<div className="properties">{quickGuide}<div className="panel-title">MESH EDIT</div>{meshTools}{modifierControls}{active?<><div className="selected-object"><Cuboid size={17}/><b>{active.name}</b><span>{active.kind==='reference'?'Reference · '+(active.referenceView??'front').toUpperCase():'Mesh'}</span></div>{multiTransformControls}<NumericTransformDraft item={active} pivotMode={pivotMode} setPivotMode={setPivotMode} cursorPosition={cursorPosition} setCursorPosition={setCursorPosition} onApply={transform=>{applyScene(items.map(item=>item.id===active.id?{...item,...transform}:item));notify('Numeric transform applied')}}/><div className="panel-title material-title">MATERIAL</div><label className="color-field"><span>Base color</span><input type="color" value={active.color} onChange={e=>update('color',e.target.value)}/><code>{active.color.toUpperCase()}</code></label>{materialControls}<div className="duplicate-options"><label>Copies<input aria-label="Duplicate count" type="number" min="1" max="10" step="1" value={duplicateCount} onChange={event=>setDuplicateCount(Math.max(1,Math.min(10,Math.floor(Number(event.target.value)||1))))}/></label><label>World X offset<input aria-label="Duplicate offset" type="number" min="-100" max="100" step="0.1" value={duplicateOffset} onChange={event=>setDuplicateOffset(Math.max(-100,Math.min(100,Number(event.target.value)||0)))}/></label><label>World Y offset<input aria-label="Duplicate offset Y" type="number" min="-100" max="100" step="0.1" value={duplicateOffsetY} onChange={event=>setDuplicateOffsetY(Math.max(-100,Math.min(100,Number(event.target.value)||0)))}/></label><label>World Z offset<input aria-label="Duplicate offset Z" type="number" min="-100" max="100" step="0.1" value={duplicateOffsetZ} onChange={event=>setDuplicateOffsetZ(Math.max(-100,Math.min(100,Number(event.target.value)||0)))}/></label></div><button className="duplicate-btn" onClick={duplicate}><Copy size={15}/> Duplicate {duplicateCount>1?duplicateCount+' objects':'object'}</button><button className="delete-btn" onClick={remove}><Trash2 size={15}/> Delete object</button></>:<div className="empty-state">Select an object in the scene to edit it.</div>}</div></>}</div>}
    {showCreate&&<div className="sheet-backdrop" onClick={()=>setShowCreate(false)}><div className="create-sheet" onClick={e=>e.stopPropagation()}><div className="sheet-handle"/><div className="sheet-heading"><div><span className="eyebrow">ADD TO SCENE</span><h2>Create object</h2></div><button className="icon-btn" onClick={()=>setShowCreate(false)}><X/></button></div><div className="reference-view-picker"><span>REFERENCE VIEW</span>{(['front','side','rear','top','interior'] as const).map(view=><button key={view} className={referenceView===view?'active':''} onClick={()=>setReferenceView(view)}>{view[0].toUpperCase()+view.slice(1)}</button>)}</div><button className="reference-create-btn" onClick={()=>referenceInput.current?.click()}><ImagePlus size={17}/> Add image reference <span>PNG · JPG · WEBP · max 2 MB</span></button><button className="reference-create-btn" onClick={()=>modelInput.current?.click()}><Upload size={17}/> Import 3D model <span>GLB · max 50 MB · up to 100 meshes</span></button><div className="create-grid">{[{k:'box',n:'Cube',s:'Basic geometry'},{k:'sphere',n:'Sphere',s:'Smooth surface'},{k:'cylinder',n:'Cylinder',s:'Round primitive'},{k:'cone',n:'Cone',s:'Tapered shape'},{k:'torus',n:'Torus',s:'Ring geometry'},{k:'plane',n:'Plane',s:'Flat surface'}].map(o=><button className="create-card" key={o.k} onClick={()=>addObject(o.k)}><div className="primitive-icon"><Cuboid size={22}/></div><b>{o.n}</b><small>{o.s}</small></button>)}</div></div></div>}
    {toast&&<div className="toast" role="status" aria-live="polite"><Check size={15}/>{toast}</div>}
  </main>
}