import { describe, expect, it } from 'vitest'
import { createBoxMesh, setEdgeSeams, validateMeshData } from './mesh'
import {
  evaluateMeshModifiers,
  evaluateModifierOffsets,
  mirrorMesh,
  moveModifierInStack,
  subdivideCatmullClark,
  solidifyMesh,
  type ArrayModifier,
  type BevelModifier,
  type MirrorModifier,
} from './modifiers'

const array = (overrides: Partial<ArrayModifier> = {}): ArrayModifier => ({
  id: 'array-1', type: 'array', enabled: true, count: 3, axis: 'x', offset: 2, ...overrides,
})

const mirror = (overrides: Partial<MirrorModifier> = {}): MirrorModifier => ({
  id: 'mirror-1', type: 'mirror', enabled: true, axis: 'x', merge: true, mergeDistance: .001, ...overrides,
})

const bevel = (overrides: Partial<BevelModifier> = {}): BevelModifier => ({
  id: 'bevel-1', type: 'bevel', enabled: true, faces: [0, 1], width: .15, depth: .08, ...overrides,
})

describe('non-destructive modifier evaluation', () => {
  it('reorders modifiers without mutating the source stack and respects boundaries', () => {
    const stack = [array(), mirror(), bevel()]
    const moved = moveModifierInStack(stack, 'bevel-1', -1)
    expect(moved.map(modifier => modifier.type)).toEqual(['array', 'bevel', 'mirror'])
    expect(stack.map(modifier => modifier.type)).toEqual(['array', 'mirror', 'bevel'])
    expect(moveModifierInStack(stack, 'array-1', -1)).toBe(stack)
    expect(moveModifierInStack(stack, 'missing', 1)).toBe(stack)
  })

  it('rejects duplicate modifier identifiers before evaluation', () => {
    expect(() => evaluateModifierOffsets([array(), array()])).toThrow('IDs must be unique')
    expect(() => evaluateMeshModifiers(createBoxMesh(), [mirror(), mirror()])).toThrow('IDs must be unique')
  })
  it('creates the requested array instances along the chosen local axis', () => {
    expect(evaluateModifierOffsets([array()])).toEqual([[0,0,0],[2,0,0],[4,0,0]])
    expect(evaluateModifierOffsets([array({ axis: 'z', offset: -1 })])).toEqual([[0,0,0],[0,0,-1],[0,0,-2]])
  })

  it('skips disabled modifiers and keeps the source instance', () => {
    expect(evaluateModifierOffsets([array({ enabled: false })])).toEqual([[0,0,0]])
  })

  it('composes multiple modifiers as a cartesian stack', () => {
    expect(evaluateModifierOffsets([
      array({ count: 2, axis: 'x', offset: 3 }),
      array({ id: 'array-2', count: 2, axis: 'z', offset: 4 }),
    ])).toEqual([[0,0,0],[3,0,0],[0,0,4],[3,0,4]])
  })

  it('rejects unsafe counts, offsets and excessive evaluated instances', () => {
    expect(() => evaluateModifierOffsets([array({ count: 0 })])).toThrow('integer from 1 to 100')
    expect(() => evaluateModifierOffsets([array({ offset: Number.NaN })])).toThrow('finite')
    expect(() => evaluateModifierOffsets([array({ enabled: false, count: 0 })])).toThrow('integer from 1 to 100')
    expect(() => evaluateModifierOffsets([array({ count: 100 }), array({ id: 'second', count: 100 })])).toThrow('2000')
  })

  it('mirrors editable topology without mutating the source mesh', () => {
    const source = createBoxMesh(1, 1, 1, 'Half mesh')
    const mirrored = mirrorMesh(source, mirror())
    expect(source.vertices).toHaveLength(8)
    expect(mirrored.vertices).toHaveLength(16)
    expect(mirrored.faces).toHaveLength(12)
    expect(() => evaluateMeshModifiers(source, [mirror()])).not.toThrow()
    expect(evaluateMeshModifiers(source, [mirror()]).faces).toHaveLength(12)
  })

  it('keeps disabled Mirror modifiers non-destructive and validates merge settings', () => {
    const source = createBoxMesh()
    expect(evaluateMeshModifiers(source, [mirror({ enabled: false })])).toBe(source)
    expect(() => mirrorMesh(source, mirror({ mergeDistance: 2 }))).toThrow('between 0 and 1')
  })

  it('mirrors seam metadata onto reflected topology while preserving original seams', () => {
    const source = setEdgeSeams(createBoxMesh(), [0], true)
    const result = mirrorMesh(source, mirror())
    expect(source.seams).toHaveLength(1)
    expect(result.seams).toHaveLength(2)
    expect(result.seams!.every(([a,b]) => result.edges.some(([x,y]) => (x===a&&y===b)||(x===b&&y===a)))).toBe(true)
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('evaluates a non-destructive bevel on independent selected faces', () => {
    const source = createBoxMesh()
    const result = evaluateMeshModifiers(source, [bevel()])
    expect(source.vertices).toHaveLength(8)
    expect(result.vertices).toHaveLength(16)
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('rejects adjacent faces and unsafe bevel parameters', () => {
    const source = createBoxMesh()
    expect(() => evaluateMeshModifiers(source, [bevel({ faces: [0, 2] })])).toThrow('share an edge')
    expect(() => evaluateMeshModifiers(source, [bevel({ width: .5 })])).toThrow('less than 0.49')
    expect(() => evaluateMeshModifiers(source, [bevel({ faces: [0, 0] })])).toThrow('unique')
  })
})

describe('Catmull-Clark subdivision surface', () => {
  it('subdivides a closed cube into 24 quads with valid topology', () => {
    const source=createBoxMesh(), result=subdivideCatmullClark(source,1)
    expect(source.vertices).toHaveLength(8); expect(result.vertices).toHaveLength(26); expect(result.faces).toHaveLength(24)
    expect(result.faces.every(face=>face.vertices.length===4)).toBe(true); expect(validateMeshData(result).valid).toBe(true)
  })
  it('supports multiple levels and rejects unsafe levels', () => {
    const result=subdivideCatmullClark(createBoxMesh(),2)
    expect(result.vertices).toHaveLength(98); expect(result.faces).toHaveLength(96); expect(validateMeshData(result).valid).toBe(true)
    expect(()=>subdivideCatmullClark(createBoxMesh(),4)).toThrow('from 1 to 3')
  })
  it('interpolates UVs independently for every face corner', () => {
    const result=subdivideCatmullClark(createBoxMesh(),1)
    expect(result.faces.every(face=>face.uvs.length===4&&face.uvs.every(uv=>uv.every(Number.isFinite)))).toBe(true)
  })

  it('propagates marked UV seams into child edges across multiple subdivision levels', () => {
    const source = setEdgeSeams(createBoxMesh(), [0], true)
    const once = subdivideCatmullClark(source, 1)
    expect(source.seams).toHaveLength(1)
    expect(once.seams).toHaveLength(2)
    expect(once.seams!.every(([a,b]) => once.edges.some(([x,y]) => (x===a&&y===b)||(x===b&&y===a)))).toBe(true)
    const twice = subdivideCatmullClark(source, 2)
    expect(twice.seams).toHaveLength(4)
    expect(validateMeshData(twice).valid).toBe(true)
  })
  it('evaluates as a non-destructive modifier', () => {
    const source=createBoxMesh(), result=evaluateMeshModifiers(source,[{id:'subd',type:'subdivision',enabled:true,levels:1}])
    expect(result.faces).toHaveLength(24); expect(source.faces).toHaveLength(6)
    expect(()=>evaluateMeshModifiers(source,[{id:'subd',type:'subdivision',enabled:true,levels:4}])).toThrow('from 1 to 3')
  })
})

describe('Solidify thickness modifier',()=>{
 const solidify=(overrides:Partial<import('./modifiers').SolidifyModifier>={})=>({id:'solidify-1',type:'solidify' as const,enabled:true,thickness:.2,offset:0,rim:true,...overrides})
 const plane=()=>({name:'Plane',vertices:[[0,0,0],[1,0,0],[1,1,0],[0,1,0]] as [number,number,number][],edges:[[0,1],[1,2],[2,3],[0,3]] as [number,number][],faces:[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:2}]})
 it('creates two shells and boundary rims for an open plane',()=>{const result=solidifyMesh(plane(),solidify());expect(result.vertices).toHaveLength(8);expect(result.faces).toHaveLength(6);expect(result.faces.every(face=>face.uvs.length===face.vertices.length)).toBe(true);expect(result.faces[2].materialIndex).toBe(2);expect(validateMeshData(result).valid).toBe(true)})
 it('supports centered and one-sided offsets and optional rims',()=>{const source=plane(),centered=solidifyMesh(source,solidify()),one=solidifyMesh(source,solidify({offset:-1,rim:false}));expect(centered.vertices[0][2]).toBeCloseTo(.1);expect(centered.vertices[4][2]).toBeCloseTo(-.1);expect(one.vertices[0][2]).toBeCloseTo(0);expect(one.vertices[4][2]).toBeCloseTo(-.2);expect(one.faces).toHaveLength(2)})
 it('preserves closed cube topology, seam metadata and source immutability',()=>{const source=setEdgeSeams(createBoxMesh(),[0],true),snapshot=JSON.stringify(source),result=solidifyMesh(source,solidify());expect(result.vertices).toHaveLength(16);expect(result.faces).toHaveLength(12);expect(result.seams).toHaveLength(2);expect(validateMeshData(result).valid).toBe(true);expect(JSON.stringify(source)).toBe(snapshot)})
 it('evaluates in the modifier stack and skips disabled modifiers',()=>{const source=createBoxMesh();expect(evaluateMeshModifiers(source,[solidify()]).faces).toHaveLength(12);expect(evaluateMeshModifiers(source,[solidify({enabled:false})])).toBe(source)})
 it('rejects unsafe thickness, offset and rim settings',()=>{const source=createBoxMesh();expect(()=>evaluateMeshModifiers(source,[solidify({thickness:0})])).toThrow('greater than zero');expect(()=>evaluateMeshModifiers(source,[solidify({offset:1.1})])).toThrow('between -1 and 1');expect(()=>evaluateMeshModifiers(source,[solidify({rim:1 as unknown as boolean})])).toThrow('boolean')})
})
