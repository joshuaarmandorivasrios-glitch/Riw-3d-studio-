import { describe, expect, it } from 'vitest'
import { getBoundaryEdgeSelection, getBoundaryVertexSelection, getConnectedEdgeSelection, getConnectedVertexSelection, getEdgeLoopSelection, getEdgeRingSelection, getFaceNeighbors, getLooseVertexSelection, getNonManifoldEdgeSelection, getNonManifoldVertexSelection, getSharpEdgeSelection, getSimilarFaceAreaSelection, getSimilarFaceMaterialSelection, getSimilarFaceNormalSelection, getSeamEdgeSelection, getVertexValenceSelection, growEdgeSelection, growFaceSelection, growVertexSelection, selectConnectedFaces, shrinkEdgeSelection, shrinkFaceSelection, shrinkVertexSelection, toggleIndexSelection } from './selection'
import type { MeshData } from '../geometry/mesh'

describe('mesh selection state', () => {
  it('starts a fresh selection when additive mode is off', () => {
    expect(toggleIndexSelection([1, 3], 4, false)).toEqual([4])
  })

  it('adds and toggles vertices in additive mode', () => {
    expect(toggleIndexSelection([1], 3, true)).toEqual([1, 3])
    expect(toggleIndexSelection([1, 3], 1, true)).toEqual([3])
  })

  it('ignores invalid vertex indices', () => {
    const current = [2]
    expect(toggleIndexSelection(current, -1, true)).toBe(current)
    expect(toggleIndexSelection(current, 1.5, false)).toBe(current)
  })
})


const connectedMesh: MeshData = {
  name: 'selection-test',
  vertices: [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[2,0,0],[2,1,0],[4,0,0],[5,0,0],[4,1,0]],
  edges: [[0,1],[1,2],[2,3],[3,0],[0,2],[1,4],[4,5],[5,2],[6,7],[7,8],[8,6]],
  faces: [
    { vertices:[0,1,2], uvs:[[0,0],[1,0],[1,1]], materialIndex:0 },
    { vertices:[0,2,3], uvs:[[0,0],[1,1],[0,1]], materialIndex:0 },
    { vertices:[1,4,5,2], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
    { vertices:[6,7,8], uvs:[[0,0],[1,0],[0,1]], materialIndex:0 },
  ],
}

describe('edge-connected face selection', () => {
  it('finds neighbors only through shared edges', () => {
    expect(getFaceNeighbors(connectedMesh)).toEqual([[1,2],[0],[0],[]])
  })
  it('grows one ring and filters invalid or duplicate indices', () => {
    expect(growFaceSelection(connectedMesh,[1,1,99,-1])).toEqual([0,1])
  })
  it('shrinks by removing selected boundary faces', () => {
    expect(shrinkFaceSelection(connectedMesh,[0,1])).toEqual([1])
  })
  it('preserves isolated faces during shrink', () => {
    expect(shrinkFaceSelection(connectedMesh,[3])).toEqual([3])
  })
  it('selects the complete edge-connected region', () => {
    expect(selectConnectedFaces(connectedMesh,[1])).toEqual([0,1,2])
    expect(selectConnectedFaces(connectedMesh,[1,3])).toEqual([0,1,2,3])
  })
  it('returns an empty result for invalid seeds', () => {
    expect(selectConnectedFaces(connectedMesh,[99,-1])).toEqual([])
  })
})

const quadStripMesh: MeshData = {
  name: 'quad-strip',
  vertices: [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,2,0],[1,2,0]],
  edges: [[0,1],[1,3],[2,3],[0,2],[3,5],[4,5],[2,4]],
  faces: [
    { vertices:[0,1,3,2], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
    { vertices:[2,3,5,4], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
  ],
}

describe('quad edge-ring selection', () => {
  it('walks across opposite edges through connected quad faces', () => {
    expect(getEdgeRingSelection(quadStripMesh, [0])).toEqual([0,2,5])
  })
  it('keeps valid seed edges and ignores invalid indices', () => {
    expect(getEdgeRingSelection(quadStripMesh, [0,0,99,-1])).toEqual([0,2,5])
    expect(getEdgeRingSelection(quadStripMesh, [99,-1])).toEqual([])
  })
  it('stops when the opposite edge belongs to a non-quad face', () => {
    const mesh: MeshData = {
      ...quadStripMesh,
      faces: [quadStripMesh.faces[0], { vertices:[2,3,5], uvs:[[0,0],[1,0],[1,1]], materialIndex:0 }],
    }
    expect(getEdgeRingSelection(mesh, [0])).toEqual([0,2])
  })
})

const regularGridMesh: MeshData = (() => {
  const vertices: MeshData['vertices'] = []
  for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) vertices.push([x,y,0])
  const faces: MeshData['faces'] = []
  for (let y = 0; y < 3; y += 1) for (let x = 0; x < 3; x += 1) {
    const a = y * 4 + x, b = a + 1, d = a + 4, c = d + 1
    faces.push({ vertices:[a,b,c,d], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 })
  }
  const edges = new Map<string, [number,number]>()
  faces.forEach(face => face.vertices.forEach((a,index) => {
    const b = face.vertices[(index + 1) % face.vertices.length]
    edges.set(a < b ? `${a}:${b}` : `${b}:${a}`, [a,b])
  }))
  return { name:'regular-grid', vertices, faces, edges:[...edges.values()] }
})()

describe('connected edge-loop selection', () => {
  it('continues through regular four-valence quad vertices, unlike an edge ring', () => {
    const seed = regularGridMesh.edges.findIndex(([a,b]) => a === 5 && b === 6)
    const expected = [[4,5],[5,6],[6,7]].map(pair =>
      regularGridMesh.edges.findIndex(([a,b]) => (a === pair[0] && b === pair[1]) || (a === pair[1] && b === pair[0])),
    ).sort((a,b) => a-b)
    expect(getEdgeLoopSelection(regularGridMesh, [seed])).toEqual(expected)
  })
  it('keeps valid seed edges and stops at boundary vertices', () => {
    expect(getEdgeLoopSelection(regularGridMesh, [999,-1])).toEqual([])
    const boundarySeed = regularGridMesh.edges.findIndex(([a,b]) => a === 0 && b === 1)
    expect(getEdgeLoopSelection(regularGridMesh, [boundarySeed])).toEqual([boundarySeed])
  })
})


describe('topology edge filters', () => {
  it('selects only edges used by one face as boundary edges', () => {
    const selected = getBoundaryEdgeSelection(quadStripMesh)
    const expected = quadStripMesh.edges.flatMap(([a,b], index) =>
      [[0,1],[1,3],[2,3],[0,2],[3,5],[4,5],[2,4]].filter(pair =>
        (pair[0]===a&&pair[1]===b)||(pair[0]===b&&pair[1]===a),
      ).length && !((a===2&&b===3)||(a===3&&b===2)) ? [index] : [],
    )
    expect(selected).toEqual(expected)
    expect(selected).not.toContain(quadStripMesh.edges.findIndex(([a,b]) =>
      (a===2&&b===3)||(a===3&&b===2),
    ))
  })

  it('selects only edges shared by more than two faces as non-manifold', () => {
    const mesh: MeshData = {
      name: 'non-manifold-edge',
      vertices: [[0,0,0],[1,0,0],[0,1,0],[0,-1,0],[0,0,1]],
      edges: [[0,1],[1,2],[2,0],[0,3],[3,1],[1,4],[4,0]],
      faces: [
        { vertices:[0,1,2], uvs:[[0,0],[1,0],[0,1]], materialIndex:0 },
        { vertices:[1,0,3], uvs:[[0,0],[1,0],[0,1]], materialIndex:0 },
        { vertices:[0,1,4], uvs:[[0,0],[1,0],[0,1]], materialIndex:0 },
      ],
    }
    expect(getNonManifoldEdgeSelection(mesh)).toEqual([0])
    expect(getBoundaryEdgeSelection(mesh)).toEqual([1,2,3,4,5,6])
  })

  it('returns empty filters when the mesh has no matching edges', () => {
    expect(getNonManifoldEdgeSelection(quadStripMesh)).toEqual([])
    expect(getBoundaryEdgeSelection({ ...quadStripMesh, faces: [] })).toEqual([])
  })
})



describe('UV seam edge selection', () => {
  it('selects only marked seam edges using undirected edge identity', () => {
    const seam = quadStripMesh.edges.findIndex(([a,b]) => (a===2&&b===3)||(a===3&&b===2))
    const mesh: MeshData = { ...quadStripMesh, seams: [[3,2]] }
    expect(getSeamEdgeSelection(mesh)).toEqual([seam])
    expect(getSeamEdgeSelection({ ...quadStripMesh, seams: [] })).toEqual([])
    expect(getSeamEdgeSelection(quadStripMesh)).toEqual([])
  })
})


describe('sharp edge selection by dihedral angle', () => {
 const folded: MeshData = { name:'folded', vertices:[[0,0,0],[1,0,0],[0,1,0],[0,0,1]], edges:[[0,1],[1,2],[2,0],[0,3],[3,1]], faces:[{vertices:[0,1,2],uvs:[[0,0],[1,0],[0,1]],materialIndex:0},{vertices:[1,0,3],uvs:[[0,0],[1,0],[0,1]],materialIndex:0}] }
 it('selects a folded shared edge above the angle threshold',()=>{expect(getSharpEdgeSelection(folded,30)).toEqual([0]);expect(getSharpEdgeSelection(folded,100)).toEqual([])})
 it('does not select coplanar edges or boundary edges',()=>{expect(getSharpEdgeSelection(quadStripMesh,1)).toEqual([]);expect(getSharpEdgeSelection(folded,0)).toEqual([0])})
 it('rejects thresholds outside 0–180 degrees',()=>{expect(()=>getSharpEdgeSelection(folded,-1)).toThrow('between 0 and 180');expect(()=>getSharpEdgeSelection(folded,181)).toThrow('between 0 and 180');expect(()=>getSharpEdgeSelection(folded,Number.NaN)).toThrow('between 0 and 180')})
 it('excludes non-manifold edges',()=>{const mesh:MeshData={name:'three-face',vertices:[[0,0,0],[1,0,0],[0,1,0],[0,-1,0],[0,0,1]],edges:[[0,1],[1,2],[2,0],[0,3],[3,1],[1,4],[4,0]],faces:[{vertices:[0,1,2],uvs:[[0,0],[1,0],[0,1]],materialIndex:0},{vertices:[1,0,3],uvs:[[0,0],[1,0],[0,1]],materialIndex:0},{vertices:[0,1,4],uvs:[[0,0],[1,0],[0,1]],materialIndex:0}]};expect(getSharpEdgeSelection(mesh,1)).not.toContain(0)})
})


describe('vertex topology filters', () => {
  const looseAndOpenMesh: MeshData = {
    name: 'loose-and-open',
    vertices: [...quadStripMesh.vertices, [8, 8, 0], [9, 8, 0]],
    edges: [...quadStripMesh.edges, [6, 7]],
    faces: quadStripMesh.faces,
  }

  it('selects vertices not referenced by any face, including wire-only vertices', () => {
    expect(getLooseVertexSelection(looseAndOpenMesh)).toEqual([6, 7])
    expect(getLooseVertexSelection(quadStripMesh)).toEqual([])
  })

  it('selects unique endpoints of all boundary edges', () => {
    expect(getBoundaryVertexSelection(quadStripMesh)).toEqual([0, 1, 2, 3, 4, 5])
    expect(getBoundaryVertexSelection({ ...quadStripMesh, faces: [] })).toEqual([])
  })

  it('selects endpoints of non-manifold edges without duplicates', () => {
    const mesh: MeshData = {
      name: 'non-manifold-vertex-filter',
      vertices: [[0,0,0],[1,0,0],[0,1,0],[0,-1,0],[0,0,1]],
      edges: [[0,1],[1,2],[2,0],[0,3],[3,1],[1,4],[4,0]],
      faces: [
        { vertices:[0,1,2], uvs:[[0,0],[1,0],[0,1]], materialIndex:0 },
        { vertices:[1,0,3], uvs:[[0,0],[1,0],[0,1]], materialIndex:0 },
        { vertices:[0,1,4], uvs:[[0,0],[1,0],[0,1]], materialIndex:0 },
      ],
    }
    expect(getNonManifoldVertexSelection(mesh)).toEqual([0, 1])
    expect(getNonManifoldVertexSelection(quadStripMesh)).toEqual([])
  })
})


describe('vertex valence selection', () => {
  it('selects vertices by exact valence and valence ranges', () => {
    expect(getVertexValenceSelection(quadStripMesh, 2)).toEqual([0, 1, 4, 5])
    expect(getVertexValenceSelection(quadStripMesh, 3)).toEqual([2, 3])
    expect(getVertexValenceSelection(quadStripMesh, 2, 3)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('ignores duplicate edge connections and validates ranges', () => {
    const mesh = { ...quadStripMesh, edges: [...quadStripMesh.edges, [0, 1] as [number, number]] }
    expect(getVertexValenceSelection(mesh, 2)).toEqual([0, 1, 4, 5])
    expect(() => getVertexValenceSelection(mesh, -1)).toThrow('non-negative integers')
    expect(() => getVertexValenceSelection(mesh, 3, 2)).toThrow('maximum >= minimum')
  })
})


describe('similar face-area selection', () => {
  it('selects faces with matching 3D area from one or more seeds', () => {
    expect(getSimilarFaceAreaSelection(connectedMesh, [0])).toEqual([0, 1, 3])
    expect(getSimilarFaceAreaSelection(connectedMesh, [2])).toEqual([2])
    expect(getSimilarFaceAreaSelection(connectedMesh, [0, 2])).toEqual([0, 1, 2, 3])
  })

  it('uses a relative tolerance and excludes degenerate faces', () => {
    const mesh: MeshData = {
      ...connectedMesh,
      vertices: [...connectedMesh.vertices, [6, 0, 0]],
      faces: [...connectedMesh.faces, { vertices:[0,1,9], uvs:[[0,0],[1,0],[0,1]], materialIndex:0 }],
    }
    expect(getSimilarFaceAreaSelection(mesh, [0], 0)).toEqual([0, 1, 3])
    expect(getSimilarFaceAreaSelection(mesh, [0], 0.6)).toContain(2)
  })

  it('ignores invalid seeds and rejects invalid tolerances', () => {
    expect(getSimilarFaceAreaSelection(connectedMesh, [99, -1])).toEqual([])
    expect(() => getSimilarFaceAreaSelection(connectedMesh, [0], -0.1)).toThrow('between 0 (inclusive) and 1')
    expect(() => getSimilarFaceAreaSelection(connectedMesh, [0], 1)).toThrow('between 0 (inclusive) and 1')
  })
})


describe('similar face normal and material selection', () => {
  const angled: MeshData = {
    name:'angled-faces', vertices:[[0,0,0],[1,0,0],[0,1,0],[0,0,1],[1,1,0]],
    edges:[[0,1],[1,2],[2,0],[1,0],[0,3],[3,1],[1,4],[4,2]],
    faces:[
      {vertices:[0,1,2],uvs:[[0,0],[1,0],[0,1]],materialIndex:0},
      {vertices:[1,0,3],uvs:[[0,0],[1,0],[0,1]],materialIndex:1},
      {vertices:[0,1,4],uvs:[[0,0],[1,0],[1,1]],materialIndex:0},
    ],
  }
  it('selects faces with aligned normals and respects the angular threshold',()=>{
    expect(getSimilarFaceNormalSelection(angled,[0],5)).toEqual([0,2])
    expect(getSimilarFaceNormalSelection(angled,[0],89)).toEqual([0,2])
    expect(getSimilarFaceNormalSelection(angled,[0],90)).toEqual([0,1,2])
    expect(getSimilarFaceNormalSelection(angled,[1],5)).toEqual([1])
  })
  it('matches normal direction, not opposite winding, and ignores invalid seeds',()=>{
    const reversed: MeshData={...angled,faces:[...angled.faces,{vertices:[2,1,0],uvs:[[0,1],[1,0],[0,0]],materialIndex:0}]}
    expect(getSimilarFaceNormalSelection(reversed,[0],0)).toEqual([0,2])
    expect(getSimilarFaceNormalSelection(angled,[99,-1])).toEqual([])
    expect(()=>getSimilarFaceNormalSelection(angled,[0],181)).toThrow('between 0 and 180')
  })
  it('selects all faces sharing one or more seed material indices',()=>{
    expect(getSimilarFaceMaterialSelection(angled,[0])).toEqual([0,2])
    expect(getSimilarFaceMaterialSelection(angled,[1])).toEqual([1])
    expect(getSimilarFaceMaterialSelection(angled,[0,1])).toEqual([0,1,2])
    expect(getSimilarFaceMaterialSelection(angled,[99])).toEqual([])
  })
})


describe('connected vertex and edge component selection', () => {
  it('selects vertices reachable through mesh edges, including wire components', () => {
    const mesh: MeshData = {
      name:'vertex-components',
      vertices:[[0,0,0],[1,0,0],[2,0,0],[5,0,0],[6,0,0],[9,0,0]],
      edges:[[0,1],[1,2],[3,4]],
      faces:[],
    }
    expect(getConnectedVertexSelection(mesh,[1])).toEqual([0,1,2])
    expect(getConnectedVertexSelection(mesh,[1,3])).toEqual([0,1,2,3,4])
    expect(getConnectedVertexSelection(mesh,[5])).toEqual([5])
    expect(getConnectedVertexSelection(mesh,[99,-1])).toEqual([])
  })

  it('selects every edge connected through shared endpoints', () => {
    expect(getConnectedEdgeSelection(connectedMesh,[0])).toEqual([0,1,2,3,4,5,6,7])
    expect(getConnectedEdgeSelection(connectedMesh,[8])).toEqual([8,9,10])
    expect(getConnectedEdgeSelection(connectedMesh,[0,8])).toEqual([0,1,2,3,4,5,6,7,8,9,10])
    expect(getConnectedEdgeSelection(connectedMesh,[99,-1])).toEqual([])
  })

  it('ignores malformed edge references without traversing invalid indices', () => {
    const mesh: MeshData = {
      name:'malformed-selection-input',
      vertices:[[0,0,0],[1,0,0]],
      edges:[[0,1],[0,99],[-1,1],[1,1]],
      faces:[],
    }
    expect(getConnectedVertexSelection(mesh,[0])).toEqual([0,1])
    expect(getConnectedEdgeSelection(mesh,[0])).toEqual([0])
  })
})


describe('vertex and edge selection grow/shrink', () => {
  it('grows vertex selection through one edge-connected ring', () => {
    expect(growVertexSelection(quadStripMesh, [0])).toEqual([0, 1, 2])
    expect(growVertexSelection(quadStripMesh, [0, 0, 99])).toEqual([0, 1, 2])
    expect(growVertexSelection(quadStripMesh, [99])).toEqual([])
  })

  it('shrinks vertex selection by removing vertices adjacent to unselected vertices', () => {
    expect(shrinkVertexSelection(regularGridMesh, [5, 6, 9, 10])).toEqual([])
    expect(shrinkVertexSelection(regularGridMesh, regularGridMesh.vertices.map((_, index) => index))).toEqual(regularGridMesh.vertices.map((_, index) => index))
    expect(shrinkVertexSelection({ name: 'isolated', vertices: [[0,0,0]], edges: [], faces: [] }, [0])).toEqual([0])
  })

  it('grows edge selection through edges sharing either endpoint', () => {
    expect(growEdgeSelection(quadStripMesh, [0])).toEqual([0, 1, 3])
    expect(growEdgeSelection(quadStripMesh, [0, 0, 999])).toEqual([0, 1, 3])
    expect(growEdgeSelection(quadStripMesh, [999])).toEqual([])
  })

  it('shrinks edge selection by removing edges touching unselected incident edges', () => {
    const all = quadStripMesh.edges.map((_, index) => index)
    expect(shrinkEdgeSelection(quadStripMesh, all)).toEqual(all)
    expect(shrinkEdgeSelection(quadStripMesh, [0, 1, 3])).toEqual([0, 1])
  })

  it('ignores malformed edge references while growing and shrinking', () => {
    const malformed: MeshData = { name: 'bad-edge', vertices: [[0,0,0],[1,0,0]], edges: [[0,1],[0,9],[-1,1]], faces: [] }
    expect(growVertexSelection(malformed, [0])).toEqual([0,1])
    expect(shrinkVertexSelection(malformed, [0,1])).toEqual([0,1])
    expect(growEdgeSelection(malformed, [0])).toEqual([0])
    expect(shrinkEdgeSelection(malformed, [0])).toEqual([0])
  })
})
