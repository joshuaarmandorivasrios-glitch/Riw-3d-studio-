import { describe, expect, it } from 'vitest'
import { createProjectDocument, migrateLegacyProject } from './project-storage'

describe('RIW project document schema', () => {
  it('creates a versioned project with a stable active scene', () => {
    const document = createProjectDocument([{ id: 'cube' }], '  Workshop  ', '2026-12-22T12:00:00.000Z')
    expect(document).toMatchObject({
      format: 'riw3d-project',
      version: 2,
      id: 'riw3d-active-project',
      name: 'Workshop',
      createdAt: '2026-12-22T12:00:00.000Z',
      updatedAt: '2026-12-22T12:00:00.000Z',
      activeSceneId: 'scene-main',
      scenes: [{ id: 'scene-main', name: 'Scene', objects: [{ id: 'cube' }] }],
    })
  })

  it('migrates the legacy local scene array without losing objects', () => {
    const legacy = [{ id: 'cube', position: [0, 1, 0] }, { id: 'sphere', position: [2, 1, 0] }]
    const migrated = migrateLegacyProject(legacy, [], '2026-12-22T12:00:00.000Z')
    expect(migrated.version).toBe(2)
    expect(migrated.scenes[0].objects).toEqual(legacy)
    expect(migrated.scenes[0].name).toBe('Scene')
  })

  it('migrates exported version-one RIW projects and retains their name and creation date', () => {
    const legacy = {
      format: 'riw3d-project',
      version: 1,
      name: 'Old workshop',
      createdAt: '2025-01-01T00:00:00.000Z',
      objects: [{ id: 'mesh-1' }],
    }
    const migrated = migrateLegacyProject(legacy, [], '2026-12-22T12:00:00.000Z')
    expect(migrated.name).toBe('Old workshop')
    expect(migrated.createdAt).toBe('2025-01-01T00:00:00.000Z')
    expect(migrated.scenes[0].objects).toEqual([{ id: 'mesh-1' }])
  })

  it('keeps a valid version-two multi-scene document intact', () => {
    const document = createProjectDocument([{ id: 'cube' }], 'Workshop')
    document.scenes.push({ id: 'scene-second', name: 'Scene 2', objects: [{ id: 'sphere' }] })
    const migrated = migrateLegacyProject(document, [])
    expect(migrated).toEqual(document)
    expect(migrated.scenes).toHaveLength(2)
  })

  it('uses the provided safe fallback for malformed legacy data', () => {
    const fallback = [{ id: 'safe-cube' }]
    const migrated = migrateLegacyProject({ format: 'unknown', objects: 'not-an-array' }, fallback)
    expect(migrated.scenes[0].objects).toEqual(fallback)
  })
})
