import { describe, expect, it } from 'vitest'
import { assignFaceMaterial, bevelFace, bevelFaces, createBoxMesh, simplifyCollinearVertices, mergeCoplanarTriangles, extrudeFace, extrudeFaces, faceIdForTriangle, insetFace, insetFaces, loopCutEdge, moveVertices, moveVerticesProportionally, mergeVertices, mergeVerticesByDistance, fillBoundaryLoop, gridFillBoundaryLoop, bridgeBoundaryLoops, dissolveCoplanarEdges, flipSelectedFaces, recalculateClosedMeshNormals, inspectMeshDiagnostics, removeLooseVertices, triangulateSelectedFaces, rebuildEdges, splitEdge, splitEdges, setFaceUVs, planarUnwrapFaces, triangulateMesh, setEdgeSeams, preserveEdgeSeams, unwrapSeamIslands, getUvIslandFaceGroups, inspectUvOverlaps, packUvIslands, projectCurvedUVs, sculptMesh, sculptMeshStroke, slideVertices, slideEdgeLoop, separateSelectedFaces, deleteSelectedFaces, deleteSelectedVertices, deleteSelectedEdges, bisectMesh, knifeCutFace, knifeCutFacePolyline, knifeCutCoplanarPatch, knifeCutCoplanarPatchPolyline, traceKnifeSurfacePath, knifeCutSurfacePolyline, validateMeshData, type MeshData } from './mesh'

describe('RIW editable mesh kernel', () => {
  it('creates separate packed UV islands at marked seams and shares UVs across uncut edges', () => {
    const faces = [
      { vertices: [0, 1, 4, 3], uvs: [[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][], materialIndex: 0 },
      { vertices: [1, 2, 5, 4], uvs: [[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][], materialIndex: 0 },
    ]
    const source: MeshData = {
      name: 'Two quads',
      vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0]],
      faces,
      edges: rebuildEdges(faces),
    }
    const sharedEdge = source.edges.findIndex(([a, b]) => (a === 1 && b === 4) || (a === 4 && b === 1))
    expect(sharedEdge).toBeGreaterThanOrEqual(0)

    const connected = unwrapSeamIslands(source, [0, 1])
    expect(connected.faces[0].uvs[1]).toEqual(connected.faces[1].uvs[0])
    expect(connected.faces[0].uvs[2]).toEqual(connected.faces[1].uvs[3])

    const marked = setEdgeSeams(source, [sharedEdge], true)
    const separated = unwrapSeamIslands(marked, [0, 1], 0.02)
    expect(separated.faces[0].uvs[1]).not.toEqual(separated.faces[1].uvs[0])
    expect(separated.faces[0].uvs[2]).not.toEqual(separated.faces[1].uvs[3])
    for (const face of separated.faces) for (const [u, v] of face.uvs) {
      expect(u).toBeGreaterThanOrEqual(0)
      expect(u).toBeLessThanOrEqual(1)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
    expect(source.faces).toEqual(faces)
    expect(validateMeshData(separated).valid).toBe(true)
  })

  it('rejects invalid seam-island unwrap selections and margins', () => {
    const source = createBoxMesh()
    expect(() => unwrapSeamIslands(source, [])).toThrow('Select at least one face')
    expect(() => unwrapSeamIslands(source, [0, 0])).toThrow('duplicate')
    expect(() => unwrapSeamIslands(source, [999])).toThrow('out-of-range')
    expect(() => unwrapSeamIslands(source, [0], 0.25)).toThrow('margin')
  })

  it('marks and clears selected UV seams immutably and validates seam topology', () => {
    const source = createBoxMesh()
    const original = structuredClone(source)
    const marked = setEdgeSeams(source, [0, 2], true)
    expect(marked.seams).toEqual([source.edges[0], source.edges[2]])
    expect(source).toEqual(original)
    expect(validateMeshData(marked).valid).toBe(true)

    const cleared = setEdgeSeams(marked, [0], false)
    expect(cleared.seams).toEqual([source.edges[2]])
    expect(marked.seams).toHaveLength(2)
    expect(() => setEdgeSeams(source, [], true)).toThrow('Select at least one')
    expect(() => setEdgeSeams(source, [0, 0], true)).toThrow('duplicate')
    expect(() => setEdgeSeams(source, [999], true)).toThrow('out-of-range')

    const invalid = { ...source, seams: [[0, 99] as [number, number]] }
    expect(validateMeshData(invalid).valid).toBe(false)
  })

  it('preserves only UV seams whose edges survive topology changes', () => {
    const source = createBoxMesh()
    const retainedIndex = source.edges.findIndex(([a, b]) => (a === 0 && b === 1) || (a === 1 && b === 0))
    const removedIndex = source.edges.findIndex(([a, b]) => a > 2 || b > 2)
    const marked = setEdgeSeams(source, [retainedIndex, removedIndex], true)
    const faces = [{ vertices: [0, 1, 2], uvs: [[0, 0], [1, 0], [0, 1]] as [number, number][], materialIndex: 0 }]
    const next: MeshData = { name: 'Triangle', vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces, edges: rebuildEdges(faces) }
    const preserved = preserveEdgeSeams(marked, next)
    expect(preserved.seams).toEqual([[0, 1]])
    expect(validateMeshData(preserved).valid).toBe(true)
  })

  it('generates a separate bounded UV2 atlas tile for every triangle for AO maps', () => {
    const buffers = triangulateMesh(createBoxMesh())
    expect(buffers.uv2s).toHaveLength(buffers.positions.length / 3 * 2)
    expect(buffers.uv2s.every(value => value >= 0 && value <= 1)).toBe(true)
    const grid = Math.ceil(Math.sqrt(buffers.faceIds.length / 3))
    const tiles = new Set<string>()
    for (let triangle = 0; triangle < buffers.faceIds.length / 3; triangle++) {
      const values = [0, 1, 2].map(corner => [buffers.uv2s[(triangle * 3 + corner) * 2], buffers.uv2s[(triangle * 3 + corner) * 2 + 1]])
      const columns = values.map(([u]) => Math.min(grid - 1, Math.floor(u * grid)))
      const rows = values.map(([, v]) => Math.min(grid - 1, Math.floor(v * grid)))
      expect(new Set(columns).size).toBe(1)
      expect(new Set(rows).size).toBe(1)
      const tile = columns[0] + ':' + rows[0]
      expect(tiles.has(tile)).toBe(false)
      tiles.add(tile)
    }
    expect(tiles.size).toBe(buffers.faceIds.length / 3)
  })
  it('assigns a material slot to selected faces while preserving other face data', () => {
    const source = createBoxMesh()
    const original = structuredClone(source)
    const result = assignFaceMaterial(source, [1, 4], 2)
    expect(result.faces.map(face => face.materialIndex)).toEqual([0, 2, 0, 0, 2, 0])
    expect(result.faces[1].vertices).toEqual(source.faces[1].vertices)
    expect(result.faces[1].uvs).toEqual(source.faces[1].uvs)
    expect(source).toEqual(original)
    expect(validateMeshData(result)).toEqual({ valid: true, errors: [] })
  })

  it('rejects empty, duplicate, invalid selections and unsafe material slots', () => {
    const mesh = createBoxMesh()
    expect(() => assignFaceMaterial(mesh, [], 1)).toThrow(/at least one face/)
    expect(() => assignFaceMaterial(mesh, [0, 0], 1)).toThrow(/duplicate/)
    expect(() => assignFaceMaterial(mesh, [6], 1)).toThrow(/out-of-range/)
    expect(() => assignFaceMaterial(mesh, [0], 32)).toThrow(/between 0 and 31/)
    expect(() => assignFaceMaterial(mesh, [0], -1)).toThrow(/between 0 and 31/)
  })
  it('creates a valid closed box with eight vertices, twelve edges and six faces', () => {
    const mesh = createBoxMesh()
    expect(mesh.vertices).toHaveLength(8)
    expect(mesh.edges).toHaveLength(12)
    expect(mesh.faces).toHaveLength(6)
    expect(validateMeshData(mesh)).toEqual({ valid: true, errors: [] })
  })

  it('extrudes a face into a cap and four side quads without mutating the source', () => {
    const source = createBoxMesh()
    const result = extrudeFace(source, 0, 0.75)
    expect(source.vertices).toHaveLength(8)
    expect(source.faces).toHaveLength(6)
    expect(result.vertices).toHaveLength(12)
    expect(result.faces).toHaveLength(10)
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('insets a face and preserves valid manifold-style face loops', () => {
    const result = insetFace(createBoxMesh(), 2, 0.2)
    expect(result.vertices).toHaveLength(12)
    expect(result.faces).toHaveLength(10)
    expect(validateMeshData(result).valid).toBe(true)
  })


  it('bevels a face with a validated inset cap and offset', () => {
    const result = bevelFace(createBoxMesh(), 0, 0.15, 0.08)
    expect(result.vertices).toHaveLength(12)
    expect(result.faces).toHaveLength(10)
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('rejects invalid face indices and unsafe operation parameters', () => {
    const mesh = createBoxMesh()
    expect(() => extrudeFace(mesh, 99, 1)).toThrow('Face index is out of range')
    expect(() => extrudeFace(mesh, 0, 0)).toThrow('Extrusion distance')
    expect(() => insetFace(mesh, 0, 0.5)).toThrow('Inset amount')
  })

  it('triangulates polygon faces and retains one UV pair per output vertex', () => {
    const result = triangulateMesh(createBoxMesh())
    expect(result.positions).toHaveLength(36 * 3)
    expect(result.uvs).toHaveLength(36 * 2)
    expect(result.faceIds).toHaveLength(36)
  })

  it('moves selected vertices without mutating the source mesh', () => {
    const source = createBoxMesh()
    const result = moveVertices(source, [0, 1], [0, 1, 0])
    expect(source.vertices[0][1]).toBe(-0.5)
    expect(result.vertices[0][1]).toBe(0.5)
    expect(result.vertices[1][1]).toBe(0.5)
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('splits an edge in every incident face and interpolates corner UVs', () => {
    const source = createBoxMesh()
    const result = splitEdge(source, 0)
    expect(source.vertices).toHaveLength(8)
    expect(result.vertices).toHaveLength(9)
    expect(result.faces.filter(face => face.vertices.includes(8))).toHaveLength(2)
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('rejects invalid vertex selections and edge indices', () => {
    const mesh = createBoxMesh()
    expect(() => moveVertices(mesh, [99], [1, 0, 0])).toThrow('Vertex selection')
    expect(() => splitEdge(mesh, 99)).toThrow('Edge index is out of range')
  })





  it('planar unwraps selected faces into separate packed UV islands without mutating topology', () => {
    const source = createBoxMesh()
    const result = planarUnwrapFaces(source, [0, 2, 4])
    expect(source.faces[0].uvs).toEqual([[0,0],[1,0],[1,1],[0,1]])
    expect(result.vertices).toEqual(source.vertices)
    expect(result.edges).toEqual(source.edges)
    expect(result.faces.map(face => face.vertices)).toEqual(source.faces.map(face => face.vertices))
    const islands = [0, 2, 4].map(index => result.faces[index].uvs)
    islands.forEach(uvs => {
      expect(uvs).toHaveLength(4)
      uvs.flat().forEach(value => expect(value).toBeGreaterThanOrEqual(0))
      uvs.flat().forEach(value => expect(value).toBeLessThanOrEqual(1))
    })
    const bounds = islands.map(uvs => ({
      minU: Math.min(...uvs.map(uv => uv[0])), maxU: Math.max(...uvs.map(uv => uv[0])),
      minV: Math.min(...uvs.map(uv => uv[1])), maxV: Math.max(...uvs.map(uv => uv[1])),
    }))
    for (let i = 0; i < bounds.length; i += 1) {
      for (let j = i + 1; j < bounds.length; j += 1) {
        const separated = bounds[i].maxU <= bounds[j].minU + 1e-8 ||
          bounds[j].maxU <= bounds[i].minU + 1e-8 ||
          bounds[i].maxV <= bounds[j].minV + 1e-8 ||
          bounds[j].maxV <= bounds[i].minV + 1e-8
        expect(separated).toBe(true)
      }
    }
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('packs all six box faces into a non-overlapping atlas with consistent bounds', () => {
    const source = createBoxMesh()
    const original = structuredClone(source)
    const result = planarUnwrapFaces(source, [0, 1, 2, 3, 4, 5], 0.025)
    expect(source).toEqual(original)
    const bounds = result.faces.map(face => ({
      minU: Math.min(...face.uvs.map(uv => uv[0])), maxU: Math.max(...face.uvs.map(uv => uv[0])),
      minV: Math.min(...face.uvs.map(uv => uv[1])), maxV: Math.max(...face.uvs.map(uv => uv[1])),
    }))
    bounds.forEach(box => {
      expect(box.minU).toBeGreaterThanOrEqual(-1e-8)
      expect(box.minV).toBeGreaterThanOrEqual(-1e-8)
      expect(box.maxU).toBeLessThanOrEqual(1 + 1e-8)
      expect(box.maxV).toBeLessThanOrEqual(1 + 1e-8)
    })
    for (let i = 0; i < bounds.length; i += 1) {
      for (let j = i + 1; j < bounds.length; j += 1) {
        const gapU = Math.max(bounds[j].minU - bounds[i].maxU, bounds[i].minU - bounds[j].maxU)
        const gapV = Math.max(bounds[j].minV - bounds[i].maxV, bounds[i].minV - bounds[j].maxV)
        expect(Math.max(gapU, gapV)).toBeGreaterThan(0.045)
      }
    }
    expect(validateMeshData(result)).toEqual({ valid: true, errors: [] })
  })

  it('preserves unselected UVs and rejects invalid unwrap requests', () => {
    const source = createBoxMesh()
    const result = planarUnwrapFaces(source, [1])
    expect(result.faces[0].uvs).toEqual(source.faces[0].uvs)
    expect(result.faces[1].uvs).not.toEqual(source.faces[1].uvs)
    expect(() => planarUnwrapFaces(source, [])).toThrow('Select at least one face')
    expect(() => planarUnwrapFaces(source, [0, 0])).toThrow('duplicate')
    expect(() => planarUnwrapFaces(source, [99])).toThrow('duplicate or out-of-range')
    expect(() => planarUnwrapFaces(source, [0], 0.25)).toThrow('margin')
  })

  it('updates per-corner UVs immutably without changing adjacent face UVs', () => {
    const source = createBoxMesh()
    const replacement: [number,number][] = [[0.1,0.2],[0.9,0.2],[0.9,0.8],[0.1,0.8]]
    const result = setFaceUVs(source, 0, replacement)
    expect(result.faces[0].uvs).toEqual(replacement)
    expect(result.faces[1].uvs).toEqual(source.faces[1].uvs)
    expect(source.faces[0].uvs).not.toEqual(replacement)
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('rejects invalid UV face indices, corner counts and non-finite coordinates', () => {
    const mesh = createBoxMesh()
    expect(() => setFaceUVs(mesh, 99, mesh.faces[0].uvs)).toThrow('out of range')
    expect(() => setFaceUVs(mesh, 0, [[0,0]])).toThrow('corner count')
    expect(() => setFaceUVs(mesh, 0, [[0,0],[1,0],[1,1],[Number.NaN,1]])).toThrow('finite bounded')
  })

  it('carries edited per-corner UVs through triangulation in the correct corner order', () => {
    const source = createBoxMesh()
    const replacement: [number,number][] = [[0.1,0.2],[0.9,0.2],[0.9,0.8],[0.1,0.8]]
    const edited = setFaceUVs(source, 0, replacement)
    const buffers = triangulateMesh(edited)
    const expectedUvs = edited.faces.flatMap(face => {
      const values: number[] = []
      for (let corner = 1; corner < face.vertices.length - 1; corner += 1) {
        for (const index of [0, corner, corner + 1]) values.push(...face.uvs[index])
      }
      return values
    })
    expect(buffers.positions).toHaveLength(108)
    expect(buffers.uvs).toEqual(expectedUvs)
    expect(buffers.uvs.slice(0, 12)).toEqual([
      ...replacement[0], ...replacement[1], ...replacement[2],
      ...replacement[0], ...replacement[2], ...replacement[3],
    ])
    expect(buffers.faceIds.slice(0, 6)).toEqual([0,0,0,0,0,0])
  })

  it('subdivides multiple original edges by stable endpoint identity', () => {
    const source = createBoxMesh()
    const result = splitEdges(source, [0, 1])
    expect(source.vertices).toHaveLength(8)
    expect(result.vertices).toHaveLength(10)
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('rejects empty, duplicate and invalid multi-edge selections', () => {
    const mesh = createBoxMesh()
    expect(() => splitEdges(mesh, [])).toThrow('Edge selection is empty')
    expect(() => splitEdges(mesh, [0, 0])).toThrow('duplicate')
    expect(() => splitEdges(mesh, [0, 99])).toThrow('out-of-range')
  })

  it('cuts a closed quad edge loop into four validated faces without mutating the source', () => {
    const source = createBoxMesh()
    const result = loopCutEdge(source, 0)
    expect(source.vertices).toHaveLength(8)
    expect(source.faces).toHaveLength(6)
    expect(result.vertices).toHaveLength(12)
    expect(result.faces).toHaveLength(10)
    expect(result.faces.every(face => face.vertices.length === 4)).toBe(true)
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('supports an off-center loop cut and rejects unsafe factors', () => {
    const result = loopCutEdge(createBoxMesh(), 0, 0.25)
    expect(result.vertices[8]).toEqual([-0.25, -0.5, 0.5])
    expect(() => loopCutEdge(createBoxMesh(), 0, 0)).toThrow('Loop cut factor')
    expect(() => loopCutEdge(createBoxMesh(), 99)).toThrow('Edge index is out of range')
  })


  it('batch-extrudes two opposite faces without changing the source mesh', () => {
    const source = createBoxMesh()
    const result = extrudeFaces(source, [0, 1], 0.5)
    expect(source.vertices).toHaveLength(8)
    expect(result.vertices).toHaveLength(16)
    expect(result.faces).toHaveLength(14)
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('batch-insets and batch-bevels independent opposite faces', () => {
    const source = createBoxMesh()
    const inset = insetFaces(source, [0, 1], 0.2)
    const bevel = bevelFaces(source, [0, 1], 0.15, 0.08)
    expect(inset.vertices).toHaveLength(16)
    expect(bevel.vertices).toHaveLength(16)
    expect(validateMeshData(inset).valid).toBe(true)
    expect(validateMeshData(bevel).valid).toBe(true)
  })

  it('rejects empty, duplicate, out-of-range and adjacent multi-face selections', () => {
    const mesh = createBoxMesh()
    expect(() => extrudeFaces(mesh, [], 0.5)).toThrow('Face selection is empty')
    expect(() => extrudeFaces(mesh, [0, 0], 0.5)).toThrow('duplicate')
    expect(() => insetFaces(mesh, [0, 99], 0.2)).toThrow('out-of-range')
    expect(() => bevelFaces(mesh, [0, 2], 0.15, 0.08)).toThrow('share an edge')
  })

  it('maps raycast triangle indices to polygon face IDs in non-indexed geometry', () => {
    const result = triangulateMesh(createBoxMesh())
    expect(faceIdForTriangle(result.faceIds, 0)).toBe(result.faceIds[0])
    expect(faceIdForTriangle(result.faceIds, 1)).toBe(result.faceIds[3])
    expect(faceIdForTriangle(result.faceIds, -1)).toBeNull()
    expect(faceIdForTriangle(result.faceIds, 999)).toBeNull()
  })

  it('rejects malformed mesh documents without throwing', () => {
    expect(validateMeshData(null as unknown as ReturnType<typeof createBoxMesh>).valid).toBe(false)
    expect(validateMeshData({ name: 'Broken', vertices: [], edges: [], faces: [] } as ReturnType<typeof createBoxMesh>).valid).toBe(false)
  })

  it('rejects stale edges that are not referenced by any face', () => {
    const mesh = createBoxMesh()
    mesh.edges.push([0, 6])
    expect(validateMeshData(mesh).valid).toBe(false)
  })

  it('reports invalid topology instead of silently accepting missing vertices', () => {
    const mesh = createBoxMesh()
    mesh.faces[0].vertices[0] = 999
    expect(validateMeshData(mesh).valid).toBe(false)
  })

  it('removes redundant collinear edge-split vertices while preserving shape and UVs', () => {
    const source = splitEdge(createBoxMesh(), 0)
    const result = simplifyCollinearVertices(source)
    expect(source.vertices).toHaveLength(9)
    expect(result.vertices).toHaveLength(8)
    expect(result.faces).toHaveLength(6)
    expect(result.faces.every(face => face.vertices.length === 4)).toBe(true)
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result).valid).toBe(true)
    expect(result.vertices).toEqual(createBoxMesh().vertices)
  })

  it('does not remove corners whose UV coordinates are not linearly interpolated', () => {
    const split = splitEdge(createBoxMesh(), 0)
    split.faces[0].uvs[1] = [0.25, 0.9]
    const result = simplifyCollinearVertices(split)
    expect(result.vertices).toHaveLength(9)
  })

  it('rejects invalid simplification tolerances', () => {
    expect(() => simplifyCollinearVertices(createBoxMesh(), 0)).toThrow('tolerance')
    expect(() => simplifyCollinearVertices(createBoxMesh(), 1)).toThrow('tolerance')
  })

  it('knife-cuts a convex open quad with interpolated UVs and retained material data', () => {
    const faces=[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:2}]
    const source:MeshData={name:'Knife quad',vertices:[[0,0,0],[2,0,0],[2,2,0],[0,2,0]],faces,edges:rebuildEdges(faces),seams:[[0,1]]}
    const original=structuredClone(source)
    const result=knifeCutFace(source,0,[1,0,0],[1,2,0])
    expect(result.faces).toHaveLength(2)
    expect(result.vertices).toHaveLength(6)
    expect(result.faces.every(face=>face.materialIndex===2)).toBe(true)
    expect(result.faces.every(face=>face.uvs.length===face.vertices.length)).toBe(true)
    expect(result.faces.flatMap(face=>face.uvs)).toContainEqual([0.5,0])
    expect(result.seams).toHaveLength(2)
    expect(validateMeshData(result).valid).toBe(true)
    expect(source).toEqual(original)
  })

  it('rejects unsafe Knife strokes outside the supported convex open-face boundary', () => {
    const faces=[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:0}]
    const source:MeshData={name:'Knife quad',vertices:[[0,0,0],[1,0,0],[1,1,0],[0,1,0]],faces,edges:rebuildEdges(faces)}
    expect(()=>knifeCutFace(source,0,[0.5,0.5,0],[0.5,1,0])).toThrow('boundary edges')
    expect(()=>knifeCutFace(source,0,[-0.2,0,0],[0.5,1,0])).toThrow('selected face')
    expect(()=>knifeCutFace(source,0,[0.5,0,0],[0.5,0,0])).toThrow('too short')
    expect(()=>knifeCutFace(source,8,[0,0.5,0],[1,0.5,0])).toThrow('out of range')
  })



  it('knife-cuts a convex face with a sampled multi-segment stroke and preserves UVs, material and seams', () => {
    const faces=[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:2}]
    const source:MeshData={name:'Polyline Knife',vertices:[[0,0,0],[2,0,0],[2,2,0],[0,2,0]],faces,edges:rebuildEdges(faces),seams:[[0,1]]}
    const original=structuredClone(source)
    const result=knifeCutFacePolyline(source,0,[[0.5,0,0],[0.9,0.8,0],[1.1,1.1,0],[1.5,2,0]])
    expect(result.faces).toHaveLength(2)
    expect(result.vertices).toHaveLength(8)
    expect(result.faces.every(face=>face.materialIndex===2)).toBe(true)
    expect(result.faces.every(face=>face.uvs.length===face.vertices.length&&face.uvs.flat().every(Number.isFinite))).toBe(true)
    expect(result.seams).toEqual([[0,4],[4,1]])
    expect(validateMeshData(result).valid).toBe(true)
    expect(source).toEqual(original)
  })

  it('rejects unsafe multi-segment Knife paths without changing the source mesh', () => {
    const faces=[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:0}]
    const source:MeshData={name:'Polyline Knife safety',vertices:[[0,0,0],[2,0,0],[2,2,0],[0,2,0]],faces,edges:rebuildEdges(faces)}
    const original=structuredClone(source)
    expect(()=>knifeCutFacePolyline(source,0,[[0.5,0,0],[1,1,0],[1.5,2,0.1]])).toThrow('face plane')
    expect(()=>knifeCutFacePolyline(source,0,[[0.5,0,0],[2.5,1,0],[1.5,2,0]])).toThrow('inside')
    expect(()=>knifeCutFacePolyline(source,0,[[0.5,0,0],[1,1,0],[1,1,0],[1.5,2,0]])).toThrow('duplicate')
    expect(()=>knifeCutFacePolyline(source,0,[[0.5,0,0],[1.5,2,0]])).toThrow('3 to 128')
    expect(()=>knifeCutFacePolyline(source,0,[[0.5,0,0],[1.5,1.5,0],[0.5,1.5,0],[1.5,0.5,0],[1.8,2,0]])).toThrow('self-intersect')
    expect(source).toEqual(original)
  })

  it('knife-cuts across connected coplanar faces with shared intersection vertices and per-face UV/material preservation', () => {
    const faces=[
      {vertices:[0,1,4,3],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:2},
      {vertices:[1,2,5,4],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:3},
    ]
    const source:MeshData={name:'Two connected quads',vertices:[[0,0,0],[1,0,0],[2,0,0],[0,2,0],[1,2,0],[2,2,0]],faces,edges:rebuildEdges(faces),seams:[[1,4]]}
    const original=structuredClone(source)
    const result=knifeCutCoplanarPatch(source,0,[0,1,0],[2,1,0])
    expect(result.faces).toHaveLength(4)
    expect(result.vertices).toHaveLength(9)
    expect(result.faces.map(face=>face.materialIndex)).toEqual([2,2,3,3])
    expect(result.faces.every(face=>face.uvs.length===face.vertices.length)).toBe(true)
    const sharedCutVertex=result.vertices.filter(point=>Math.abs(point[0]-1)<1e-7&&Math.abs(point[1]-1)<1e-7)
    expect(sharedCutVertex).toHaveLength(1)
    expect(result.seams).toHaveLength(2)
    expect(validateMeshData(result).valid).toBe(true)
    expect(source).toEqual(original)
  })

  it('rejects Knife strokes that leave the coplanar patch or cross existing vertices', () => {
    const faces=[
      {vertices:[0,1,4,3],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:0},
      {vertices:[1,2,5,4],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:0},
    ]
    const source:MeshData={name:'Two connected quads',vertices:[[0,0,0],[1,0,0],[2,0,0],[0,2,0],[1,2,0],[2,2,0]],faces,edges:rebuildEdges(faces)}
    expect(()=>knifeCutCoplanarPatch(source,0,[0,1,0],[2,1,0.2])).toThrow('starting face plane')
    expect(()=>knifeCutCoplanarPatch(source,0,[0,0,0],[2,2,0])).toThrow('existing vertices')
    expect(()=>knifeCutCoplanarPatch(source,0,[0,1,0],[3,1,0])).toThrow('boundary')
    expect(()=>knifeCutCoplanarPatch(source,99,[0,1,0],[2,1,0])).toThrow('out of range')
  })

  it('knife-cuts a three-face span across a larger coplanar grid with one shared vertex per crossed edge', () => {
    const vertices:Array<[number,number,number]>=[]
    for(let y=0;y<=3;y++)for(let x=0;x<=3;x++)vertices.push([x,y,0])
    const faces:MeshData['faces']=[]
    for(let y=0;y<3;y++)for(let x=0;x<3;x++){
      const a=y*4+x,b=a+1,d=a+4,c=d+1
      faces.push({vertices:[a,b,c,d],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:(x+y)%3})
    }
    const source:MeshData={name:'Three-face Knife span',vertices,faces,edges:rebuildEdges(faces),seams:[[5,9],[6,10]]}
    const original=structuredClone(source)
    const result=knifeCutCoplanarPatch(source,3,[0,1.5,0],[3,1.5,0])
    expect(result.faces).toHaveLength(12)
    expect(result.vertices).toHaveLength(20)
    expect(result.faces.filter(face=>face.materialIndex===1)).toHaveLength(4)
    expect(result.faces.every(face=>face.uvs.length===face.vertices.length)).toBe(true)
    expect(result.seams).toContainEqual([5,16])
    expect(result.seams).toContainEqual([16,9])
    expect(validateMeshData(result).valid).toBe(true)
    expect(source).toEqual(original)
  })


  it('knife-cuts a curved sampled stroke across multiple coplanar faces with welded edge hits', () => {
    const vertices:Array<[number,number,number]>=[]
    for(let y=0;y<=3;y++)for(let x=0;x<=3;x++)vertices.push([x,y,0])
    const faces:MeshData['faces']=[]
    for(let y=0;y<3;y++)for(let x=0;x<3;x++){const a=y*4+x,b=a+1,d=a+4,c=d+1;faces.push({vertices:[a,b,c,d],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:(x+y)%3})}
    const source:MeshData={name:'Curved coplanar Knife',vertices,faces,edges:rebuildEdges(faces),seams:[[1,5]]}
    const original=structuredClone(source)
    const stroke:[[number,number,number],[number,number,number],[number,number,number],[number,number,number],[number,number,number]]=[[0,0.5,0],[0.7,0.65,0],[1.4,0.7,0],[2.2,0.65,0],[3,0.5,0]]
    const result=knifeCutCoplanarPatchPolyline(source,0,stroke)
    expect(result.faces.length).toBeGreaterThan(source.faces.length)
    expect(result.vertices.length).toBeGreaterThan(source.vertices.length+2)
    expect(result.faces.every(face=>face.uvs.length===face.vertices.length&&face.uvs.flat().every(Number.isFinite))).toBe(true)
    expect(result.faces.every(face=>face.materialIndex>=0&&face.materialIndex<3)).toBe(true)
    const seamVertex=result.vertices.findIndex((point,index)=>index>=source.vertices.length&&Math.abs(point[0]-1)<1e-6&&point[1]>0&&point[1]<1)
    expect(seamVertex).toBeGreaterThanOrEqual(source.vertices.length)
    expect(result.seams).toContainEqual([1,seamVertex])
    expect(result.seams).toContainEqual([seamVertex,5])
    expect(validateMeshData(result).valid).toBe(true)
    expect(source).toEqual(original)
  })

  it('rejects a sampled Knife path that revisits a face or leaves the coplanar patch', () => {
    const faces=[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:0}]
    const source:MeshData={name:'Knife path safety',vertices:[[0,0,0],[2,0,0],[2,2,0],[0,2,0]],faces,edges:rebuildEdges(faces)}
    expect(()=>knifeCutCoplanarPatchPolyline(source,0,[[0.5,0,0],[1,2.5,0],[1.5,2,0]])).toThrow()
    expect(()=>knifeCutCoplanarPatchPolyline(source,0,[[0.5,0,0],[1,1,0],[1.5,2,0.1]])).toThrow('starting face plane')
  })

  it('does not silently extend a coplanar Knife stroke onto a folded neighboring face', () => {
    const faces=[
      {vertices:[0,1,4,3],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:0},
      {vertices:[1,2,5,4],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:1},
    ]
    const source:MeshData={name:'Folded Knife surface',vertices:[[0,0,0],[1,0,0],[2,0,0],[0,2,0],[1,2,0],[2,2,0.4]],faces,edges:rebuildEdges(faces)}
    expect(()=>knifeCutCoplanarPatch(source,0,[0,1,0],[2,1,0.2])).toThrow('starting face plane')
    expect(()=>knifeCutCoplanarPatch(source,0,[0,1,0],[2,1,0])).toThrow('boundary')
    expect(validateMeshData(source).valid).toBe(true)
  })

  it('bisects a box with a capped planar cut while preserving source and face-corner attributes', () => {
    const source = createBoxMesh()
    const original = structuredClone(source)
    const result = bisectMesh(source, 0, 0)
    expect(result.faces).toHaveLength(11)
    expect(result.vertices.length).toBe(12)
    expect(result.faces.at(-1)?.vertices).toHaveLength(4)
    expect(result.faces.every(face => face.uvs.length === face.vertices.length)).toBe(true)
    expect(result.faces.every(face => face.uvs.every(uv => uv.every(Number.isFinite)))).toBe(true)
    expect(result.vertices.slice(8).every(vertex => Math.abs(vertex[0]) < 1e-8)).toBe(true)
    expect(validateMeshData(result).valid).toBe(true)
    expect(source).toEqual(original)
  })

  it('rejects bisect planes that miss the mesh, cross existing vertices or create unsupported cuts', () => {
    const source = createBoxMesh()
    expect(() => bisectMesh(source, 0, 2)).toThrow('pass through the mesh')
    expect(() => bisectMesh(source, 0, 0.5)).toThrow('existing vertices')
    expect(() => bisectMesh(source, 1, Number.NaN)).toThrow('invalid')
    expect(() => bisectMesh(source, 0, 0.5)).toThrow()
  })

  it('fills a rectangular two-by-two boundary with a validated quad grid', () => {
    const vertices: [number,number,number][]=[]
    for(let y=0;y<=4;y++) for(let x=0;x<=4;x++) vertices.push([x,y,0])
    const faces=[]
    for(let y=0;y<4;y++) for(let x=0;x<4;x++){
      if(x>=1&&x<3&&y>=1&&y<3) continue
      const a=y*5+x,b=a+1,d=a+5,c=d+1
      faces.push({vertices:[a,b,c,d],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:0})
    }
    const source:MeshData={name:'Grid hole',vertices,faces,edges:rebuildEdges(faces)}
    const boundary=source.edges.map(([a,b],index)=>({a,b,index})).filter(edge=>{
      const a=source.vertices[edge.a],b=source.vertices[edge.b]
      const inside=(point:[number,number,number])=>point[0]>=1&&point[0]<=3&&point[1]>=1&&point[1]<=3
      const onHoleBorder=(point:[number,number,number])=>point[0]===1||point[0]===3||point[1]===1||point[1]===3
      return inside(a)&&inside(b)&&onHoleBorder(a)&&onHoleBorder(b)
    }).map(edge=>edge.index)
    expect(boundary).toHaveLength(8)
    const result=gridFillBoundaryLoop(source,boundary)
    expect(result.faces).toHaveLength(source.faces.length+4)
    expect(result.vertices).toHaveLength(source.vertices.length+1)
    expect(result.faces.slice(-4).every(face=>face.vertices.length===4)).toBe(true)
    expect(validateMeshData(result).valid).toBe(true)
    expect(source.faces).toHaveLength(12)
  })

  it('rejects a selection containing multiple disconnected boundary loops', () => {
    const vertices: [number,number,number][]=[]
    for(let y=0;y<=4;y++) for(let x=0;x<=4;x++) vertices.push([x,y,0])
    const faces=[]
    for(let y=0;y<4;y++) for(let x=0;x<4;x++){
      if(x>=1&&x<3&&y>=1&&y<3) continue
      const a=y*5+x,b=a+1,d=a+5,c=d+1
      faces.push({vertices:[a,b,c,d],uvs:[[0,0],[1,0],[1,1],[0,1]] as [number,number][],materialIndex:0})
    }
    const source:MeshData={name:'Grid hole',vertices,faces,edges:rebuildEdges(faces)}
    const allBoundary=source.edges.map(([a,b],index)=>({a,b,index})).filter(edge=>{
      let count=0
      for(const face of source.faces) for(let k=0;k<face.vertices.length;k++){
        const p=face.vertices[k],q=face.vertices[(k+1)%face.vertices.length]
        if((p===edge.a&&q===edge.b)||(p===edge.b&&q===edge.a)) count++
      }
      return count===1
    }).map(edge=>edge.index)
    expect(()=>gridFillBoundaryLoop(source,allBoundary)).toThrow('exactly one closed boundary loop')
  })

  it('rejects Grid Fill loops with unmatched opposing segment counts', () => {
    const source=createBoxMesh()
    const boundary=source.edges.map((edge,index)=>({edge,index})).filter(({edge})=>{
      let count=0
      for(const face of source.faces) for(let k=0;k<face.vertices.length;k++){
        const a=face.vertices[k],b=face.vertices[(k+1)%face.vertices.length]
        if((a===edge[0]&&b===edge[1])||(a===edge[1]&&b===edge[0])) count++
      }
      return count===1
    }).map(item=>item.index)
    expect(()=>gridFillBoundaryLoop(source,boundary)).toThrow('at least eight')
  })

})


  it('merges coplanar triangles while preserving vertex positions and source data', () => {
    const source: MeshData = { name:'Square', vertices:[[0,0,0],[1,0,0],[1,1,0],[0,1,0]] as [number,number,number][], edges:[] as [number,number][], faces:[
      {vertices:[0,1,2],uvs:[[0,0],[1,0],[1,1]] as [number,number][],materialIndex:0},
      {vertices:[0,2,3],uvs:[[0,0],[1,1],[0,1]] as [number,number][],materialIndex:0},
    ]}
    source.edges=rebuildEdges(source.faces)
    const result=mergeCoplanarTriangles(source)
    expect(result.faces).toHaveLength(1)
    expect(result.faces[0].vertices).toHaveLength(4)
    expect(result.vertices).toEqual(source.vertices)
    expect(result.edges).toHaveLength(4)
    expect(validateMeshData(result).valid).toBe(true)
    expect(source.faces).toHaveLength(2)
  })

  it('preserves adjacent triangles with UV seams or different materials', () => {
    const source = { name:'Square', vertices:[[0,0,0],[1,0,0],[1,1,0],[0,1,0]] as [number,number,number][], edges:[] as [number,number][], faces:[
      {vertices:[0,1,2],uvs:[[0,0],[1,0],[1,1]] as [number,number][],materialIndex:0},
      {vertices:[0,2,3],uvs:[[0.2,0],[0.8,1],[0,1]] as [number,number][],materialIndex:0},
    ]}
    source.edges=rebuildEdges(source.faces)
    expect(mergeCoplanarTriangles(source).faces).toHaveLength(2)
    source.faces[1].uvs=[[0,0],[1,1],[0,1]]
    source.faces[1].materialIndex=1
    expect(mergeCoplanarTriangles(source).faces).toHaveLength(2)
  })

  it('rejects unsafe triangle merge tolerances', () => {
    expect(() => mergeCoplanarTriangles(createBoxMesh(),0)).toThrow('Merge tolerance')
    expect(() => mergeCoplanarTriangles(createBoxMesh(),0.1)).toThrow('Merge tolerance')
  })


describe('merge selected vertices', () => {
  const square: MeshData = {
    name: 'Merge test',
    vertices: [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0]],
    faces: [{ vertices: [0, 1, 2, 3], uvs: [[0, 0], [1, 0], [1, 1], [0, 1]], materialIndex: 0 }],
  }

  it('welds selected vertices at their centroid and preserves surviving corner UVs', () => {
    const source = structuredClone(square)
    const result = mergeVertices(source, [0, 1])
    expect(source.vertices).toEqual(square.vertices)
    expect(source.faces).toEqual(square.faces)
    expect(result.vertices).toEqual([[1, 0, 0], [2, 2, 0], [0, 2, 0]])
    expect(result.faces).toEqual([{
      vertices: [0, 1, 2],
      uvs: [[0, 0], [1, 1], [0, 1]],
      materialIndex: 0,
    }])
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result)).toEqual({ valid: true, errors: [] })
  })

  it('rejects empty, single, duplicate and out-of-range selections', () => {
    expect(() => mergeVertices(square, [])).toThrow('at least two')
    expect(() => mergeVertices(square, [0])).toThrow('at least two')
    expect(() => mergeVertices(square, [0, 0])).toThrow('duplicate')
    expect(() => mergeVertices(square, [0, 99])).toThrow('out-of-range')
  })

  it('does not return a mesh with no surviving faces', () => {
    expect(() => mergeVertices(square, [0, 1, 2, 3])).toThrow('remove every face')
  })
})


describe('fill selected boundary loop', () => {
  const annulus: MeshData = {
    name: 'Boundary fill',
    vertices: [
      [-2,-2,0],[2,-2,0],[2,2,0],[-2,2,0],
      [-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],
    ],
    edges: [],
    faces: [
      { vertices:[0,1,5,4], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
      { vertices:[1,2,6,5], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
      { vertices:[2,3,7,6], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
      { vertices:[3,0,4,7], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
    ],
  }
  annulus.edges = rebuildEdges(annulus.faces)
  const boundaryEdges = annulus.edges.map(([a,b], index) => ({a,b,index})).filter(({a,b}) => a>=4 && b>=4).map(edge => edge.index)

  it('fills one closed boundary loop, preserves the source and generates UVs', () => {
    const result = fillBoundaryLoop(annulus, boundaryEdges)
    expect(annulus.faces).toHaveLength(4)
    expect(result.faces).toHaveLength(5)
    expect(result.faces[4].vertices).toHaveLength(4)
    expect(result.faces[4].uvs).toHaveLength(4)
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('rejects open, interior, duplicate and too-short selections', () => {
    expect(() => fillBoundaryLoop(annulus, boundaryEdges.slice(0, 3))).toThrow('closed loop')
    const interior = annulus.edges.findIndex(([a,b]) => (a===1 && b===5) || (a===5 && b===1))
    expect(() => fillBoundaryLoop(annulus, [interior, ...boundaryEdges.slice(1)])).toThrow('boundary edges')
    expect(() => fillBoundaryLoop(annulus, [boundaryEdges[0], boundaryEdges[0], ...boundaryEdges.slice(1)])).toThrow('duplicate')
    expect(() => fillBoundaryLoop(annulus, [boundaryEdges[0], boundaryEdges[1]])).toThrow('at least three')
  })
})


describe('bridge two selected boundary loops', () => {
  const twoOpenRings: MeshData = {
    name: 'Bridge test',
    vertices: [
      [-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],
      [-1,-1,2],[1,-1,2],[1,1,2],[-1,1,2],
    ],
    edges: [],
    faces: [
      { vertices:[0,1,2,3], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
      { vertices:[4,5,6,7], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
    ],
  }
  twoOpenRings.edges = rebuildEdges(twoOpenRings.faces)
  const selectedBoundaryEdges = twoOpenRings.edges.map(([a,b],index)=>({a,b,index}))
    .filter(({a,b})=>a<4&&b<4||a>=4&&b>=4).map(edge=>edge.index)

  it('connects two equal boundary loops with quads and preserves the source', () => {
    const result = bridgeBoundaryLoops(twoOpenRings, selectedBoundaryEdges)
    expect(twoOpenRings.faces).toHaveLength(2)
    expect(result.vertices).toEqual(twoOpenRings.vertices)
    expect(result.faces).toHaveLength(6)
    expect(result.faces.slice(2).every(face=>face.vertices.length===4&&face.uvs.length===4)).toBe(true)
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('rejects open, interior, unequal, duplicate and disconnected selections', () => {
    expect(()=>bridgeBoundaryLoops(twoOpenRings,[...selectedBoundaryEdges.slice(0,3),...selectedBoundaryEdges.slice(4,7)])).toThrow('simple cycle')
    const interiorMesh: MeshData = {
      name:'Interior edge fixture',
      vertices:[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[2,0,0],[2,1,0]],
      edges:[],
      faces:[
        {vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:0},
        {vertices:[1,4,5,2],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:0},
      ],
    }
    interiorMesh.edges=rebuildEdges(interiorMesh.faces)
    expect(()=>bridgeBoundaryLoops(interiorMesh,interiorMesh.edges.map((_, index) => index))).toThrow('boundary edges')
    expect(()=>bridgeBoundaryLoops(twoOpenRings,[...selectedBoundaryEdges,selectedBoundaryEdges[0]])).toThrow('duplicate')
    const unequal = structuredClone(twoOpenRings)
    unequal.faces[1].vertices=[4,5,6]
    unequal.faces[1].uvs=[[0,0],[1,0],[1,1]]
    unequal.edges=rebuildEdges(unequal.faces)
    const unequalSelection=unequal.edges.map(([a,b],index)=>({a,b,index})).filter(({a,b})=>a<4&&b<4||a>=4&&b>=4).map(edge=>edge.index)
    expect(()=>bridgeBoundaryLoops(unequal,unequalSelection)).toThrow('same number')
  })
})


describe('dissolve selected coplanar edges', () => {
  const square: MeshData = {
    name: 'Dissolve square',
    vertices: [[0,0,0],[1,0,0],[1,1,0],[0,1,0]],
    edges: [],
    faces: [
      { vertices:[0,1,2], uvs:[[0,0],[1,0],[1,1]], materialIndex:0 },
      { vertices:[0,2,3], uvs:[[0,0],[1,1],[0,1]], materialIndex:0 },
    ],
  }
  square.edges = rebuildEdges(square.faces)
  const diagonal = square.edges.findIndex(([a,b]) => a===0&&b===2)

  it('dissolves a selected internal diagonal into one convex polygon', () => {
    const result = dissolveCoplanarEdges(square, [diagonal])
    expect(square.faces).toHaveLength(2)
    expect(result.faces).toHaveLength(1)
    expect(result.faces[0].vertices).toEqual([0,1,2,3])
    expect(result.faces[0].uvs).toEqual([[0,0],[1,0],[1,1],[0,1]])
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result)).toEqual({ valid:true, errors:[] })
  })

  it('rejects UV seams, non-coplanar faces, boundary edges and invalid selections', () => {
    const seam = structuredClone(square)
    seam.faces[1].uvs[0] = [0.2,0.2]
    expect(() => dissolveCoplanarEdges(seam, [diagonal])).toThrow('UV seam')
    const folded = structuredClone(square)
    folded.vertices[3] = [0,1,0.5]
    expect(() => dissolveCoplanarEdges(folded, [diagonal])).toThrow('coplanar')
    expect(() => dissolveCoplanarEdges(square, [0])).toThrow('internal edge')
    expect(() => dissolveCoplanarEdges(square, [])).toThrow('empty')
    expect(() => dissolveCoplanarEdges(square, [diagonal,diagonal])).toThrow('duplicate')
  })
})


describe('flip selected face normals', () => {
  it('reverses selected face winding and keeps UVs attached to their vertices', () => {
    const source = createBoxMesh()
    const original = structuredClone(source)
    const result = flipSelectedFaces(source, [0, 2])
    expect(source).toEqual(original)
    expect(result.faces[0].vertices).toEqual([...source.faces[0].vertices].reverse())
    expect(result.faces[0].uvs).toEqual([...source.faces[0].uvs].reverse())
    expect(result.faces[1]).toEqual(source.faces[1])
    expect(result.faces[2].vertices).toEqual([...source.faces[2].vertices].reverse())
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result)).toEqual({ valid: true, errors: [] })
  })

  it('rejects empty, duplicate, out-of-range and invalid-mesh inputs', () => {
    const mesh = createBoxMesh()
    expect(() => flipSelectedFaces(mesh, [])).toThrow('at least one face')
    expect(() => flipSelectedFaces(mesh, [0, 0])).toThrow('duplicate')
    expect(() => flipSelectedFaces(mesh, [99])).toThrow('out-of-range')
    const invalid = structuredClone(mesh)
    invalid.faces[0].uvs.pop()
    expect(() => flipSelectedFaces(invalid, [0])).toThrow('invalid mesh')
  })
})


describe('recalculate closed mesh normals outward', () => {
  const signedVolume = (mesh: MeshData) => mesh.faces.reduce((sum, face) => {
    const origin = mesh.vertices[face.vertices[0]]
    let volume = 0
    for (let i = 1; i < face.vertices.length - 1; i += 1) {
      const b = mesh.vertices[face.vertices[i]]
      const c = mesh.vertices[face.vertices[i + 1]]
      volume += (
        origin[0] * (b[1] * c[2] - b[2] * c[1]) +
        origin[1] * (b[2] * c[0] - b[0] * c[2]) +
        origin[2] * (b[0] * c[1] - b[1] * c[0])
      ) / 6
    }
    return sum + volume
  }, 0)

  it('repairs one reversed face and produces a consistently outward closed box', () => {
    const source = createBoxMesh()
    const damaged = flipSelectedFaces(source, [2])
    const original = structuredClone(damaged)
    const result = recalculateClosedMeshNormals(damaged)
    expect(damaged).toEqual(original)
    expect(signedVolume(result)).toBeCloseTo(1, 8)
    expect(result.faces.map(face => face.vertices)).toEqual(source.faces.map(face => face.vertices))
    expect(result.faces.map(face => face.uvs)).toEqual(source.faces.map(face => face.uvs))
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result)).toEqual({ valid: true, errors: [] })
  })

  it('turns a fully inverted closed shell outward', () => {
    const source = createBoxMesh()
    const inverted = flipSelectedFaces(source, source.faces.map((_, index) => index))
    const result = recalculateClosedMeshNormals(inverted)
    expect(signedVolume(result)).toBeCloseTo(1, 8)
  })

  it('rejects open meshes and zero-volume closed components', () => {
    const open = createBoxMesh()
    open.faces.pop()
    open.edges = rebuildEdges(open.faces)
    expect(() => recalculateClosedMeshNormals(open)).toThrow('closed two-manifold')
    const flat = createBoxMesh()
    flat.vertices.forEach(vertex => { vertex[2] = 0 })
    expect(() => recalculateClosedMeshNormals(flat)).toThrow('zero-volume')
  })
})


describe('mesh topology diagnostics', () => {
  it('reports a clean closed box without mutating it', () => {
    const mesh = createBoxMesh()
    const original = structuredClone(mesh)
    expect(inspectMeshDiagnostics(mesh)).toEqual({
      boundaryEdges: 0,
      nonManifoldEdges: 0,
      looseVertices: 0,
      degenerateFaces: 0,
    })
    expect(mesh).toEqual(original)
  })

  it('counts boundary edges and loose vertices on an open mesh', () => {
    const mesh: MeshData = {
      name: 'Open quad with loose vertex',
      vertices: [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[2,2,2]],
      edges: [],
      faces: [{ vertices: [0,1,2,3], uvs: [[0,0],[1,0],[1,1],[0,1]], materialIndex: 0 }],
    }
    mesh.edges = rebuildEdges(mesh.faces)
    expect(inspectMeshDiagnostics(mesh)).toEqual({
      boundaryEdges: 4,
      nonManifoldEdges: 0,
      looseVertices: 1,
      degenerateFaces: 0,
    })
  })

  it('reports non-manifold edges and zero-area faces', () => {
    const mesh: MeshData = {
      name: 'Non-manifold and flat faces',
      vertices: [[0,0,0],[1,0,0],[0,1,0],[0,-1,0],[2,0,0]],
      edges: [],
      faces: [
        { vertices: [0,1,2], uvs: [[0,0],[1,0],[0,1]], materialIndex: 0 },
        { vertices: [1,0,3], uvs: [[0,0],[1,0],[0,1]], materialIndex: 0 },
        { vertices: [0,1,4], uvs: [[0,0],[1,0],[0,1]], materialIndex: 0 },
      ],
    }
    mesh.edges = rebuildEdges(mesh.faces)
    expect(inspectMeshDiagnostics(mesh)).toEqual({
      boundaryEdges: 6,
      nonManifoldEdges: 1,
      looseVertices: 0,
      degenerateFaces: 1,
    })
  })

  it('rejects invalid mesh data rather than hiding validation failures', () => {
    const mesh = createBoxMesh()
    mesh.faces[0].uvs.pop()
    expect(() => inspectMeshDiagnostics(mesh)).toThrow('invalid mesh')
  })
})


describe('proportional vertex editing', () => {
  it('applies full movement to selected vertices and smooth falloff to nearby vertices', () => {
    const mesh = createBoxMesh(2, 2, 2)
    const original = structuredClone(mesh)
    const result = moveVerticesProportionally(mesh, [0], [0, 1, 0], 2.5)
    expect(mesh).toEqual(original)
    expect(result.vertices[0]).toEqual([-1, 0, -1])
    expect(result.vertices[1][1]).toBeGreaterThan(-1)
    expect(result.vertices[1][1]).toBeLessThan(0)
    expect(result.vertices[2][1]).toBe(1)
    expect(result.vertices[3][1]).toBeGreaterThan(1)
    expect(result.vertices[3][1]).toBeLessThan(2)
    expect(result.edges).toEqual(mesh.edges)
    expect(validateMeshData(result)).toEqual({ valid: true, errors: [] })
  })

  it('moves selected vertices fully and leaves vertices outside the radius unchanged', () => {
    const mesh = createBoxMesh(2, 2, 2)
    const result = moveVerticesProportionally(mesh, [0], [0.5, 0, 0], 0.5)
    expect(result.vertices[0]).toEqual([-0.5, -1, -1])
    expect(result.vertices[1]).toEqual(mesh.vertices[1])
    expect(result.vertices[2]).toEqual(mesh.vertices[2])
  })

  it('rejects invalid radius, duplicate selection and invalid input', () => {
    const mesh = createBoxMesh()
    expect(() => moveVerticesProportionally(mesh, [0], [1,0,0], 0)).toThrow('radius')
    expect(() => moveVerticesProportionally(mesh, [0,0], [1,0,0], 1)).toThrow('duplicate')
    expect(() => moveVerticesProportionally(mesh, [], [1,0,0], 1)).toThrow('empty')
    expect(() => moveVerticesProportionally(mesh, [99], [1,0,0], 1)).toThrow('invalid')
  })
})


describe('topology-aware vertex slide', () => {
  const chainMesh: MeshData = {
    name: 'vertex-slide-chain',
    vertices: [[0,0,0],[1,0,0],[2,1,0]],
    edges: [[0,1],[1,2],[2,0]],
    faces: [{ vertices:[0,1,2], uvs:[[0,0],[1,0],[0,1]], materialIndex:2 }],
    seams: [[0,1]],
  }

  it('slides a valence-two vertex along its local edge-chain tangent without changing topology or face data', () => {
    const original = structuredClone(chainMesh)
    const result = slideVertices(chainMesh, [1], 0.5)
    expect(chainMesh).toEqual(original)
    expect(result.vertices[1][0]).toBeGreaterThan(1)
    expect(result.vertices[1][1]).toBeGreaterThan(0)
    expect(result.vertices[0]).toEqual(chainMesh.vertices[0])
    expect(result.vertices[2]).toEqual(chainMesh.vertices[2])
    expect(result.edges).toEqual(chainMesh.edges)
    expect(result.faces).toEqual(chainMesh.faces)
    expect(result.seams).toEqual(chainMesh.seams)
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('supports reverse and zero movement with bounded signed amounts', () => {
    const forward = slideVertices(chainMesh, [1], 0.5)
    const reverse = slideVertices(chainMesh, [1], -0.5)
    const unchanged = slideVertices(chainMesh, [1], 0)
    expect(reverse.vertices[1][0]).toBeLessThan(1)
    expect(reverse.vertices[1][1]).toBeLessThan(0)
    expect(unchanged.vertices).toEqual(chainMesh.vertices)
    expect(forward.vertices[1]).not.toEqual(reverse.vertices[1])
  })

  it('rejects ambiguous valence, duplicate/invalid selections and unsafe amounts', () => {
    expect(() => slideVertices(createBoxMesh(), [0], 0.1)).toThrow('exactly two connected edges')
    expect(() => slideVertices(chainMesh, [1,1], 0.1)).toThrow('duplicate')
    expect(() => slideVertices(chainMesh, [99], 0.1)).toThrow('invalid')
    expect(() => slideVertices(chainMesh, [], 0.1)).toThrow('at least one')
    expect(() => slideVertices(chainMesh, [1], 1.01)).toThrow('between -1 and 1')
    expect(() => slideVertices(chainMesh, [1], Number.NaN)).toThrow('between -1 and 1')
  })

  it('rejects a vertex whose two-edge tangent has no unique direction', () => {
    const reversal: MeshData = {
      ...chainMesh,
      vertices: [[0,0,0],[1,0,0],[0,0,0]],
    }
    expect(() => slideVertices(reversal, [1], 0.2)).toThrow('ambiguous slide direction')
  })
})

describe('selected-face triangulation', () => {
  it('triangulates only selected polygons and preserves UVs, materials and selection mapping', () => {
    const source = createBoxMesh()
    source.faces[0].materialIndex = 3
    const original = structuredClone(source)
    const result = triangulateSelectedFaces(source, [0, 2])
    expect(source).toEqual(original)
    expect(result.mesh.faces).toHaveLength(8)
    expect(result.selectedFaceIndices).toEqual([0, 1, 3, 4])
    expect(result.mesh.faces.slice(0, 2).map(face => face.vertices)).toEqual([
      [4, 5, 6], [4, 6, 7],
    ])
    expect(result.mesh.faces[0].uvs).toEqual([source.faces[0].uvs[0], source.faces[0].uvs[1], source.faces[0].uvs[2]])
    expect(result.mesh.faces[1].uvs).toEqual([source.faces[0].uvs[0], source.faces[0].uvs[2], source.faces[0].uvs[3]])
    expect(result.mesh.faces[0].materialIndex).toBe(3)
    expect(result.mesh.faces[2]).toEqual(source.faces[1])
    expect(result.mesh.edges).toEqual(rebuildEdges(result.mesh.faces))
    expect(validateMeshData(result.mesh)).toEqual({ valid: true, errors: [] })
  })

  it('ear-clips a concave polygon without changing its covered area, winding or UV corners', () => {
    const mesh: MeshData = {
      name: 'Concave pentagon',
      vertices: [[0,0,0],[2,0,0],[2,2,0],[1,1,0],[0,2,0]],
      edges: [],
      faces: [{
        vertices: [0,1,2,3,4],
        uvs: [[0,0],[1,0],[1,1],[0.5,0.5],[0,1]],
        materialIndex: 2,
      }],
    }
    mesh.edges = rebuildEdges(mesh.faces)
    const original = structuredClone(mesh)
    const result = triangulateSelectedFaces(mesh, [0])
    expect(mesh).toEqual(original)
    expect(result.mesh.faces).toHaveLength(3)
    expect(result.selectedFaceIndices).toEqual([0,1,2])
    expect(result.mesh.faces.every(face => face.vertices.length === 3 && face.materialIndex === 2)).toBe(true)
    expect(result.mesh.faces.every(face => face.uvs.length === 3)).toBe(true)
    const signedArea = result.mesh.faces.reduce((sum, face) => {
      const [a,b,c] = face.vertices.map(index => result.mesh.vertices[index])
      return sum + ((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])) / 2
    }, 0)
    expect(signedArea).toBeCloseTo(3, 10)
    expect(result.mesh.edges).toEqual(rebuildEdges(result.mesh.faces))
    expect(validateMeshData(result.mesh)).toEqual({ valid: true, errors: [] })
    const viewport = triangulateMesh(mesh)
    expect(viewport.positions).toHaveLength(27)
    expect(viewport.faceIds).toEqual([0,0,0,0,0,0,0,0,0])
  })

  it('keeps selected triangles selected without changing their topology', () => {
    const mesh = createBoxMesh()
    const triangle: MeshData = {
      ...mesh,
      faces: mesh.faces.map((face, index) => index === 0
        ? { ...face, vertices: face.vertices.slice(0, 3), uvs: face.uvs.slice(0, 3) }
        : face),
    }
    triangle.edges = rebuildEdges(triangle.faces)
    const result = triangulateSelectedFaces(triangle, [0])
    expect(result.mesh.faces[0]).toEqual(triangle.faces[0])
    expect(result.selectedFaceIndices).toEqual([0])
    expect(validateMeshData(result.mesh).valid).toBe(true)
  })

  it('rejects empty, duplicate and out-of-range selections', () => {
    const mesh = createBoxMesh()
    expect(() => triangulateSelectedFaces(mesh, [])).toThrow('Select at least one face')
    expect(() => triangulateSelectedFaces(mesh, [1, 1])).toThrow('duplicate')
    expect(() => triangulateSelectedFaces(mesh, [99])).toThrow('out of range')
  })
})


describe('remove loose vertices', () => {
  it('removes only unreferenced vertices and remaps topology without changing face data', () => {
    const source = createBoxMesh()
    source.vertices.push([9, 9, 9], [-4, 2, 7])
    source.edges = rebuildEdges(source.faces)
    const original = structuredClone(source)
    const result = removeLooseVertices(source)
    expect(source).toEqual(original)
    expect(result.removed).toEqual([8, 9])
    expect(result.mesh.vertices).toHaveLength(8)
    expect(result.mesh.faces).toEqual(source.faces)
    expect(result.mesh.edges).toEqual(rebuildEdges(result.mesh.faces))
    expect(validateMeshData(result.mesh)).toEqual({ valid: true, errors: [] })
  })

  it('preserves face-corner UVs and material assignments after index remapping', () => {
    const source: MeshData = {
      name: 'Loose vertex before used vertices',
      vertices: [[99,99,99],[0,0,0],[1,0,0],[1,1,0],[0,1,0]],
      edges: [],
      faces: [{ vertices: [1,2,3,4], uvs: [[0,0],[1,0],[1,1],[0,1]], materialIndex: 4 }],
    }
    source.edges = rebuildEdges(source.faces)
    const result = removeLooseVertices(source)
    expect(result.removed).toEqual([0])
    expect(result.mesh.faces[0]).toEqual({
      vertices: [0,1,2,3],
      uvs: [[0,0],[1,0],[1,1],[0,1]],
      materialIndex: 4,
    })
    expect(validateMeshData(result.mesh).valid).toBe(true)
  })

  it('returns a safe copy when no loose vertices exist and rejects invalid input', () => {
    const mesh = createBoxMesh()
    const result = removeLooseVertices(mesh)
    expect(result.removed).toEqual([])
    expect(result.mesh).not.toBe(mesh)
    expect(result.mesh).toEqual(mesh)
    const invalid = structuredClone(mesh)
    invalid.faces[0].uvs.pop()
    expect(() => removeLooseVertices(invalid)).toThrow('invalid mesh')
  })
})


describe('selected UV island transforms', () => {
  it('moves, rotates and scales selected face UVs around their combined center', async () => {
    const { transformFaceUVs } = await import('./mesh')
    const source = createBoxMesh()
    const original = structuredClone(source)
    const moved = transformFaceUVs(source, [0, 1], { offset: [0.25, -0.1] })
    expect(moved.faces[0].uvs[0]).toEqual([0.25, -0.1])
    expect(moved.faces[1].uvs[0]).toEqual([0.25, -0.1])
    expect(moved.faces[2].uvs).toEqual(source.faces[2].uvs)
    expect(source).toEqual(original)

    const rotated = transformFaceUVs(source, [0], { rotation: Math.PI / 2 })
    expect(rotated.faces[0].uvs[0][0]).toBeCloseTo(1)
    expect(rotated.faces[0].uvs[0][1]).toBeCloseTo(0)
    const scaled = transformFaceUVs(source, [0], { scale: 2 })
    expect(scaled.faces[0].uvs[0]).toEqual([-0.5, -0.5])
    expect(validateMeshData(moved).valid).toBe(true)
  })

  it('rejects invalid selections and unsafe transform values', async () => {
    const { transformFaceUVs } = await import('./mesh')
    const mesh = createBoxMesh()
    expect(() => transformFaceUVs(mesh, [], {})).toThrow('Select at least one')
    expect(() => transformFaceUVs(mesh, [0, 0], {})).toThrow('duplicate')
    expect(() => transformFaceUVs(mesh, [99], {})).toThrow('out-of-range')
    expect(() => transformFaceUVs(mesh, [0], { scale: 0 })).toThrow('positive')
    expect(() => transformFaceUVs(mesh, [0], { rotation: Number.NaN })).toThrow('finite')
  })
})


describe('UV island selection, overlap inspection and packing', () => {
  const pair = (): MeshData => {
    const faces = [
      { vertices:[0,1,4,3], uvs:[[0,0],[0.5,0],[0.5,1],[0,1]] as [number,number][], materialIndex:0 },
      { vertices:[1,2,5,4], uvs:[[0.5,0],[1,0],[1,1],[0.5,1]] as [number,number][], materialIndex:0 },
    ]
    return { name:'UV pair', vertices:[[0,0,0],[1,0,0],[2,0,0],[0,1,0],[1,1,0],[2,1,0]], edges:rebuildEdges(faces), faces }
  }
  it('groups faces into one island only when shared-edge UVs match', () => {
    const mesh=pair()
    expect(getUvIslandFaceGroups(mesh)).toEqual([[0,1]])
    const split={...mesh,faces:mesh.faces.map((face,index)=>index===1?{...face,uvs:face.uvs.map(([u,v])=>[u+0.2,v] as [number,number])}:face)}
    expect(getUvIslandFaceGroups(split)).toEqual([[0],[1]])
  })
  it('detects positive-area UV overlap but ignores shared borders', () => {
    const mesh=pair()
    expect(inspectUvOverlaps(mesh)).toEqual([])
    const overlapped={...mesh,faces:mesh.faces.map((face,index)=>index===1?{...face,uvs:face.uvs.map(([u,v])=>[u-0.35,v] as [number,number])}:face)}
    expect(inspectUvOverlaps(overlapped)).toHaveLength(1)
    expect(inspectUvOverlaps(overlapped)[0].area).toBeGreaterThan(0)
  })
  it('packs disconnected UV islands into the unit atlas and preserves their internal layout', () => {
    const mesh=pair()
    const split={...mesh,faces:mesh.faces.map((face,index)=>index===1?{...face,uvs:face.uvs.map(([u,v])=>[u+2,v] as [number,number])}:face)}
    const packed=packUvIslands(split)
    expect(packed.faces.flatMap(face=>face.uvs).every(([u,v])=>u>=-1e-8&&u<=1+1e-8&&v>=-1e-8&&v<=1+1e-8)).toBe(true)
    expect(packed.faces[0].uvs[0]).not.toEqual(packed.faces[1].uvs[0])
    expect(validateMeshData(packed).valid).toBe(true)
  })
  it('spherically projects curved geometry and safely falls back for degenerate charts', () => {
    const faces=[
      {vertices:[0,2,4],uvs:[[0,0],[0,0],[0,0]] as [number,number][],materialIndex:0},
      {vertices:[0,4,3],uvs:[[0,0],[0,0],[0,0]] as [number,number][],materialIndex:0},
      {vertices:[0,3,5],uvs:[[0,0],[0,0],[0,0]] as [number,number][],materialIndex:0},
      {vertices:[0,5,2],uvs:[[0,0],[0,0],[0,0]] as [number,number][],materialIndex:0},
      {vertices:[1,4,2],uvs:[[0,0],[0,0],[0,0]] as [number,number][],materialIndex:0},
      {vertices:[1,3,4],uvs:[[0,0],[0,0],[0,0]] as [number,number][],materialIndex:0},
      {vertices:[1,5,3],uvs:[[0,0],[0,0],[0,0]] as [number,number][],materialIndex:0},
      {vertices:[1,2,5],uvs:[[0,0],[0,0],[0,0]] as [number,number][],materialIndex:0},
    ]
    const octahedron:MeshData={name:'octahedron',vertices:[[0,1,0],[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]],edges:rebuildEdges(faces),faces}
    const projected=projectCurvedUVs(octahedron,octahedron.faces.map((_,i)=>i),0.01)
    expect(validateMeshData(projected).valid).toBe(true)
    expect(projected.faces.flatMap(face=>face.uvs).every(([u,v])=>Number.isFinite(u)&&Number.isFinite(v)&&u>=0&&u<=1&&v>=0&&v<=1)).toBe(true)
    const box=createBoxMesh(1,1,1,'degenerate spherical charts')
    expect(validateMeshData(projectCurvedUVs(box,box.faces.map((_,i)=>i),0.01)).valid).toBe(true)
  })
})

describe('sculpt brush kernel', () => {
  it('draws within a smooth bounded radius without changing the source', () => {
    const mesh=createBoxMesh(1,1,1,'sculpt')
    const before=JSON.stringify(mesh.vertices)
    const sculpted=sculptMesh(mesh,[0.5,0.5,0.5],2,0.5,'draw')
    expect(JSON.stringify(mesh.vertices)).toBe(before)
    expect(sculpted.vertices.some((point,index)=>point.some((value,axis)=>Math.abs(value-mesh.vertices[index][axis])>1e-8))).toBe(true)
    expect(validateMeshData(sculpted).valid).toBe(true)
  })
  it('interpolates a continuous stroke and keeps the source immutable', () => {
    const mesh=createBoxMesh(2,2,2,'stroke')
    const before=JSON.stringify(mesh.vertices)
    const result=sculptMeshStroke(mesh,[[-0.5,0,0],[0.5,0,0]],2,0.45,'draw')
    expect(JSON.stringify(mesh.vertices)).toBe(before)
    expect(result.vertices).not.toEqual(mesh.vertices)
    expect(validateMeshData(result).valid).toBe(true)
  })
  it('rejects empty, excessive and over-sampled stroke input', () => {
    const mesh=createBoxMesh(1,1,1,'stroke safety')
    expect(()=>sculptMeshStroke(mesh,[],1,0.5)).toThrow('1–128')
    expect(()=>sculptMeshStroke(mesh,Array.from({length:129},()=>[0,0,0] as [number,number,number]),1,0.5)).toThrow('1–128')
    expect(()=>sculptMeshStroke(mesh,[[0,0,0],[1000,0,0]],0.1,0.5)).toThrow('512-sample')
  })
  it('supports inflate and smooth brushes and rejects unsafe parameters', () => {
    const mesh=createBoxMesh(1,1,1,'sculpt')
    expect(sculptMesh(mesh,[0,0,0],2,0.4,'inflate').vertices).not.toEqual(mesh.vertices)
    expect(sculptMesh(mesh,[0,0,0],2,0.4,'smooth').vertices).not.toEqual(mesh.vertices)
    expect(()=>sculptMesh(mesh,[0,0,0],0,0.5,'draw')).toThrow('safe limits')
    expect(()=>sculptMesh(mesh,[0,0,0],1,2,'draw')).toThrow('safe limits')
  })
})



describe('delete selected faces', () => {
  it('deletes selected polygons, compacts unused vertices and preserves surviving face data', () => {
    const source = createBoxMesh()
    source.faces[1].materialIndex = 3
    source.seams = [[0, 1], [0, 4]]
    const original = structuredClone(source)
    const result = deleteSelectedFaces(source, [0])
    expect(source).toEqual(original)
    expect(result.faces).toHaveLength(5)
    expect(result.vertices).toHaveLength(8)
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(result.faces).toEqual(source.faces.slice(1))
    expect(result.faces[0].materialIndex).toBe(3)
    expect(result.seams).toBeDefined()
    expect(result.seams?.every(([a, b]) => result.edges.some(([x, y]) => x === a && y === b || x === b && y === a))).toBe(true)
    expect(validateMeshData(result)).toEqual({ valid: true, errors: [] })
  })

  it('remaps compacted vertex indices and keeps face-corner UVs aligned', () => {
    const source: MeshData = {
      name: 'delete leading face',
      vertices: [[-2,0,0],[0,0,0],[0,1,0],[-2,1,0],[2,0,0],[2,1,0]],
      faces: [
        { vertices: [0,1,2,3], uvs: [[0,0],[1,0],[1,1],[0,1]], materialIndex: 0 },
        { vertices: [1,4,5,2], uvs: [[0.1,0.2],[0.8,0.2],[0.8,0.9],[0.1,0.9]], materialIndex: 2 },
      ],
      edges: [],
      seams: [[1,4]],
    }
    source.edges = rebuildEdges(source.faces)
    const result = deleteSelectedFaces(source, [0])
    // Compaction preserves the original vertex order: old indices 1, 2, 4, 5.
    expect(result.vertices).toEqual([[0,0,0],[0,1,0],[2,0,0],[2,1,0]])
    expect(result.faces[0]).toEqual({ vertices: [0,2,3,1], uvs: source.faces[1].uvs, materialIndex: 2 })
    expect(result.seams).toEqual([[0,2]])
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('rejects empty, duplicate, out-of-range, whole-mesh and invalid-mesh input', () => {
    const source = createBoxMesh()
    expect(() => deleteSelectedFaces(source, [])).toThrow('at least one face')
    expect(() => deleteSelectedFaces(source, [0,0])).toThrow('duplicate')
    expect(() => deleteSelectedFaces(source, [99])).toThrow('out-of-range')
    expect(() => deleteSelectedFaces(source, source.faces.map((_, index) => index))).toThrow('every face')
    expect(() => deleteSelectedFaces({ ...source, faces: [] }, [0])).toThrow('invalid mesh')
  })
})

describe('delete selected vertices and edges', () => {
  it('deletes selected vertices with incident faces and preserves surviving UV/material/seam data', () => {
    const source = createBoxMesh()
    source.faces[4].materialIndex = 2
    const survivingFace = source.faces.find(face => !face.vertices.includes(0))!
    const seam = source.edges.find(edge => survivingFace.vertices.includes(edge[0]) && survivingFace.vertices.includes(edge[1]))!
    source.seams = [seam]
    const original = structuredClone(source)
    const affected = source.faces.filter(face => face.vertices.includes(0))
    const result = deleteSelectedVertices(source, [0])
    expect(source).toEqual(original)
    expect(result.faces).toHaveLength(source.faces.length - affected.length)
    expect(result.vertices).toHaveLength(7)
    expect(result.vertices).not.toContainEqual(source.vertices[0])
    expect(result.faces.map(face => face.uvs)).toEqual(source.faces.filter(face => !face.vertices.includes(0)).map(face => face.uvs))
    expect(result.faces.map(face => face.materialIndex)).toEqual(source.faces.filter(face => !face.vertices.includes(0)).map(face => face.materialIndex))
    expect(result.seams).toHaveLength(1)
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('deletes selected edges together with adjacent faces while preserving unrelated topology', () => {
    const source = createBoxMesh()
    const edgeIndex = 0
    const [a,b] = source.edges[edgeIndex]
    const adjacent = (face: MeshData['faces'][number]) => face.vertices.some((vertex, corner) => {
      const next = face.vertices[(corner + 1) % face.vertices.length]
      return (vertex===a&&next===b)||(vertex===b&&next===a)
    })
    const unaffectedFace = source.faces.find(face => !adjacent(face))!
    source.seams = [source.edges.find(edge => unaffectedFace.vertices.includes(edge[0]) && unaffectedFace.vertices.includes(edge[1]))!]
    const affected = source.faces.filter(adjacent)
    const result = deleteSelectedEdges(source, [edgeIndex])
    expect(result.faces).toHaveLength(source.faces.length - affected.length)
    expect(result.faces.map(face => face.uvs)).toEqual(source.faces.filter(face => !adjacent(face)).map(face => face.uvs))
    expect(result.seams).toHaveLength(1)
    expect(result.edges).toEqual(rebuildEdges(result.faces))
    expect(validateMeshData(result).valid).toBe(true)
  })

  it('rejects empty, duplicate, out-of-range and whole-mesh destructive selections', () => {
    const source = createBoxMesh()
    expect(() => deleteSelectedVertices(source, [])).toThrow('at least one vertex')
    expect(() => deleteSelectedVertices(source, [0,0])).toThrow('duplicate')
    expect(() => deleteSelectedVertices(source, [99])).toThrow('out-of-range')
    expect(() => deleteSelectedVertices(source, source.vertices.map((_, index) => index))).toThrow('every face')
    expect(() => deleteSelectedEdges(source, [])).toThrow('at least one edge')
    expect(() => deleteSelectedEdges(source, [0,0])).toThrow('duplicate')
    expect(() => deleteSelectedEdges(source, [99])).toThrow('out-of-range')
    expect(() => deleteSelectedEdges(source, source.edges.map((_, index) => index))).toThrow('every face')
    expect(() => deleteSelectedEdges({ ...source, faces: [] }, [0])).toThrow('invalid mesh')
  })
})

describe('separate selected faces into a new mesh', () => {
  it('creates two compact valid meshes and preserves face UVs and material assignments', () => {
    const source = createBoxMesh()
    const original = structuredClone(source)
    const result = separateSelectedFaces(source, [0, 2])
    expect(result.remaining.faces).toHaveLength(4)
    expect(result.separated.faces).toHaveLength(2)
    expect(result.separated.faces.map(face => face.uvs)).toEqual([source.faces[0].uvs, source.faces[2].uvs])
    expect(result.remaining.faces.map(face => face.uvs)).toEqual(source.faces.filter((_, index) => index !== 0 && index !== 2).map(face => face.uvs))
    expect(result.separated.vertices).toHaveLength(6)
    expect(result.remaining.vertices).toHaveLength(8)
    expect(result.separated.vertices.every(vertex => source.vertices.some(originalVertex => originalVertex.every((value, axis) => value === vertex[axis])))).toBe(true)
    expect(validateMeshData(result.remaining).valid).toBe(true)
    expect(validateMeshData(result.separated).valid).toBe(true)
    expect(source).toEqual(original)
  })

  it('keeps material indices and only remaps seams that survive in each partition', () => {
    const source = createBoxMesh()
    const marked = setEdgeSeams(source, [0, 1], true)
    const result = separateSelectedFaces(marked, [0, 1])
    expect(result.separated.faces.map(face => face.materialIndex)).toEqual([0, 0])
    expect(result.remaining.seams).toBeDefined()
    expect(result.separated.seams).toBeDefined()
    expect(validateMeshData(result.remaining).valid).toBe(true)
    expect(validateMeshData(result.separated).valid).toBe(true)
  })

  it('rejects empty, duplicate, out-of-range and whole-mesh selections', () => {
    const source = createBoxMesh()
    expect(() => separateSelectedFaces(source, [])).toThrow('Select at least one face')
    expect(() => separateSelectedFaces(source, [0, 0])).toThrow('duplicate')
    expect(() => separateSelectedFaces(source, [99])).toThrow('out-of-range')
    expect(() => separateSelectedFaces(source, source.faces.map((_, index) => index))).toThrow('Keep at least one face')
    expect(() => separateSelectedFaces({ ...source, faces: [] }, [0])).toThrow('invalid mesh')
  })
})


describe('merge vertices by distance', () => {
  const nearMesh: MeshData = {
    name: 'near-parts',
    vertices: [[0,0,0],[1,0,0],[0,1,0],[0.0005,0,0],[1,0,1],[0,1,1]],
    faces: [
      { vertices:[0,1,2], uvs:[[0,0],[1,0],[0,1]], materialIndex:0 },
      { vertices:[3,4,5], uvs:[[0.2,0.2],[0.8,0.2],[0.2,0.8]], materialIndex:1 },
    ],
    edges: [[0,1],[1,2],[2,0],[3,4],[4,5],[5,3]],
    seams: [[0,1],[3,4]],
  }

  it('welds nearby vertices transitively and keeps face UVs and material slots', () => {
    const result = mergeVerticesByDistance(nearMesh, 0.001)
    expect(result.mergedVertices).toBe(1)
    expect(result.mesh.vertices).toHaveLength(5)
    expect(result.mesh.faces).toHaveLength(2)
    expect(result.mesh.faces.map(face => face.materialIndex)).toEqual([0,1])
    expect(result.mesh.faces[1].uvs).toEqual([[0.2,0.2],[0.8,0.2],[0.2,0.8]])
    expect(validateMeshData(result.mesh).valid).toBe(true)
  })

  it('remaps valid seam metadata and does not mutate the source', () => {
    const before = JSON.stringify(nearMesh)
    const result = mergeVerticesByDistance(nearMesh, 0.001)
    expect(JSON.stringify(nearMesh)).toBe(before)
    expect(result.mesh.seams).toHaveLength(2)
    expect(result.mesh.edges).toContainEqual(result.mesh.seams![0])
  })

  it('returns the original mesh when no vertices are close enough', () => {
    const result = mergeVerticesByDistance(nearMesh, 0.0001)
    expect(result.mergedVertices).toBe(0)
    expect(result.mesh).toBe(nearMesh)
  })

  it('rejects unsafe thresholds and invalid input meshes', () => {
    expect(() => mergeVerticesByDistance(nearMesh, 0)).toThrow('greater than zero')
    expect(() => mergeVerticesByDistance(nearMesh, 2)).toThrow('no more than 1')
    expect(() => mergeVerticesByDistance({ ...nearMesh, edges: [] }, 0.001)).toThrow('invalid mesh')
  })
})


describe('quad edge-loop slide', () => {
  const grid: MeshData = {
    name: 'quad strip',
    vertices: [[0,0,0],[1,0,0],[2,0,0],[0,1,0],[1,1,0],[2,1,0],[0,2,0],[1,2,0],[2,2,0]],
    faces: [
      { vertices:[0,1,4,3], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
      { vertices:[1,2,5,4], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:1 },
      { vertices:[3,4,7,6], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:0 },
      { vertices:[4,5,8,7], uvs:[[0,0],[1,0],[1,1],[0,1]], materialIndex:1 },
    ],
    edges: [],
    seams: [[1,4]],
  }
  const source = { ...grid, edges: rebuildEdges(grid.faces) }
  const loop = [source.edges.findIndex(([a,b]) => (a===1&&b===4)||(a===4&&b===1)), source.edges.findIndex(([a,b]) => (a===4&&b===7)||(a===7&&b===4))]

  it('slides a connected edge chain toward either adjacent quad side while preserving topology and attributes', () => {
    const original = structuredClone(source)
    const positive = slideEdgeLoop(source, loop, 0.5)
    const negative = slideEdgeLoop(source, loop, -0.5)
    expect(positive.vertices).not.toEqual(source.vertices)
    expect(negative.vertices).not.toEqual(source.vertices)
    expect(positive.vertices).not.toEqual(negative.vertices)
    expect(positive.faces).toEqual(source.faces)
    expect(positive.edges).toEqual(source.edges)
    expect(positive.seams).toEqual(source.seams)
    expect(validateMeshData(positive).valid).toBe(true)
    expect(validateMeshData(negative).valid).toBe(true)
    expect(source).toEqual(original)
  })

  it('rejects empty, duplicate, invalid, disconnected, non-manifold and non-quad selections', () => {
    expect(() => slideEdgeLoop(source, [], 0.5)).toThrow('at least one')
    expect(() => slideEdgeLoop(source, [loop[0],loop[0]], 0.5)).toThrow('duplicate')
    expect(() => slideEdgeLoop(source, [999], 0.5)).toThrow('invalid index')
    expect(() => slideEdgeLoop(source, loop, 0)).toThrow('non-zero')
    expect(() => slideEdgeLoop(source, [loop[0], source.edges.findIndex(([a,b]) => (a===0&&b===1)||(a===1&&b===0))], 0.5)).toThrow()
    const triangle = { ...source, faces: [{ vertices:[0,1,4], uvs:[[0,0],[1,0],[1,1]] as [number,number][], materialIndex:0 }], edges: [[0,1],[1,4],[4,0]] as [number,number][] }
    expect(() => slideEdgeLoop(triangle, [0], 0.5)).toThrow()
  })

  it('traces a Knife stroke across a folded pair of adjacent faces by unfolding their shared edge', () => {
    const faces = [
      { vertices: [0, 1, 3, 2], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 2 },
      { vertices: [1, 4, 5, 3], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 3 },
    ]
    const source: MeshData = {
      name: 'Folded strip',
      vertices: [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[1,0,1],[1,1,1]],
      faces,
      edges: rebuildEdges(faces),
      seams: [[1,4]],
    }
    const original = structuredClone(source)
    const trace = traceKnifeSurfacePath(source, [
      { point: [0.5,0.5,0], faceIndex: 0 },
      { point: [1,0.5,0.5], faceIndex: 1 },
    ])
    expect(trace.facePaths.map(path => path.faceIndex)).toEqual([0,1])
    expect(trace.transitions).toHaveLength(1)
    expect(trace.transitions[0].edge).toEqual([1,3])
    expect(trace.transitions[0].point[0]).toBeCloseTo(1, 6)
    expect(trace.transitions[0].point[1]).toBeCloseTo(0.5, 6)
    expect(trace.transitions[0].point[2]).toBeCloseTo(0, 6)
    expect(trace.facePaths[0].points.at(-1)?.[0]).toBeCloseTo(1, 6)
    expect(trace.facePaths[1].points[0][0]).toBeCloseTo(1, 6)
    expect(source).toEqual(original)
  })

  it('rejects surface Knife samples on the wrong face and non-adjacent face jumps', () => {
    const faces = [
      { vertices: [0,1,3,2], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 0 },
      { vertices: [1,4,5,3], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 0 },
      { vertices: [4,6,7,5], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 0 },
    ]
    const source: MeshData = {
      name: 'Folded chain',
      vertices: [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[1,0,1],[1,1,1],[2,0,1],[2,1,1]],
      faces,
      edges: rebuildEdges(faces),
    }
    expect(() => traceKnifeSurfacePath(source, [
      { point: [0.5,0.5,0], faceIndex: 0 },
      { point: [1.5,0.5,1], faceIndex: 2 },
    ])).toThrow('exactly one shared edge')
    expect(() => traceKnifeSurfacePath(source, [
      { point: [0.5,0.5,0.2], faceIndex: 0 },
      { point: [1,0.5,0.5], faceIndex: 1 },
    ])).toThrow('does not lie on its declared face')
  })

  it('rejects surface Knife traversal across a non-planar face', () => {
    const faces = [
      { vertices: [0,1,3,2], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 0 },
      { vertices: [1,4,5,3], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 0 },
    ]
    const source: MeshData = {
      name: 'Warped folded strip',
      vertices: [[0,0,0],[1,0,0],[0,1,0],[1,1,0.2],[1,0,1],[1,1,1]],
      faces,
      edges: rebuildEdges(faces),
    }
    expect(() => traceKnifeSurfacePath(source, [
      { point: [0.5,0.5,0.05], faceIndex: 0 },
      { point: [1,0.5,1], faceIndex: 1 },
    ])).toThrow('requires planar faces')
  })

  it('cuts a folded two-face surface with one welded transition vertex and preserved metadata', () => {
    const faces = [
      { vertices: [0,1,3,2], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 2 },
      { vertices: [1,4,5,3], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 3 },
    ]
    const source: MeshData = {
      name: 'Folded cut fixture',
      vertices: [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[1,0,1],[1,1,1]],
      faces, edges: rebuildEdges(faces), seams: [[1,3]],
    }
    const original = structuredClone(source)
    const result = knifeCutSurfacePolyline(source, [
      { point: [0,0.5,0], faceIndex: 0 },
      { point: [1,0.5,1], faceIndex: 1 },
    ])
    expect(result.faces).toHaveLength(4)
    expect(result.vertices).toHaveLength(9)
    expect(result.vertices.filter(point => Math.hypot(point[0]-1,point[1]-0.5,point[2])<1e-6)).toHaveLength(1)
    expect(result.seams).toHaveLength(2)
    expect(result.faces.map(face => face.materialIndex).sort()).toEqual([2,2,3,3])
    expect(result.faces.every(face => face.uvs.length===face.vertices.length)).toBe(true)
    expect(validateMeshData(result).valid).toBe(true)
    expect(source).toEqual(original)
  })


  it('cuts a three-face folded chain through two shared edges without duplicate transition vertices', () => {
    const faces = [
      { vertices: [0,1,3,2], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 1 },
      { vertices: [1,4,5,3], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 2 },
      { vertices: [4,6,7,5], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 3 },
    ]
    const source: MeshData = {
      name: 'Three-face folded chain',
      vertices: [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[1,0,1],[1,1,1],[2,0,1],[2,1,1]],
      faces,
      edges: rebuildEdges(faces),
      seams: [[1,3],[4,5]],
    }
    const original = structuredClone(source)
    const result = knifeCutSurfacePolyline(source, [
      { point: [0,0.5,0], faceIndex: 0 },
      { point: [1,0.5,0.5], faceIndex: 1 },
      { point: [1.5,0.5,1], faceIndex: 2 },
      { point: [2,0.5,1], faceIndex: 2 },
    ])
    expect(result.faces).toHaveLength(6)
    expect(result.vertices).toHaveLength(14)
    expect(result.vertices.filter(point => Math.hypot(point[0]-1,point[1]-0.5,point[2])<1e-6)).toHaveLength(1)
    expect(result.vertices.filter(point => Math.hypot(point[0]-1,point[1]-0.5,point[2]-1)<1e-6)).toHaveLength(1)
    expect(result.seams).toHaveLength(4)
    expect(result.faces.map(face => face.materialIndex).sort()).toEqual([1,1,2,2,3,3])
    expect(result.faces.every(face => face.uvs.length===face.vertices.length)).toBe(true)
    expect(validateMeshData(result).valid).toBe(true)
    expect(source).toEqual(original)
  })

  it('rejects a surface Knife stroke that revisits a face', () => {
    const faces = [
      { vertices: [0,1,3,2], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 0 },
      { vertices: [1,4,5,3], uvs: [[0,0],[1,0],[1,1],[0,1]] as [number,number][], materialIndex: 0 },
    ]
    const source: MeshData = {
      name: 'Folded revisit',
      vertices: [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[1,0,1],[1,1,1]],
      faces,
      edges: rebuildEdges(faces),
    }
    expect(() => traceKnifeSurfacePath(source, [
      { point: [0.5,0.25,0], faceIndex: 0 },
      { point: [1,0.25,0.5], faceIndex: 1 },
      { point: [0.5,0.75,0], faceIndex: 0 },
    ])).toThrow('cannot revisit a face')
  })

})
