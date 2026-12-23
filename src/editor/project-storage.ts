export type ProjectScene<TObject> = {
  id: string
  name: string
  objects: TObject[]
}

export type ProjectDocument<TObject> = {
  format: 'riw3d-project'
  version: 2
  id: string
  name: string
  createdAt: string
  updatedAt: string
  activeSceneId: string
  scenes: ProjectScene<TObject>[]
}

export type RecoverySnapshot<TObject> = {
  id: string
  projectId: string
  createdAt: string
  reason: 'autosave' | 'visibility' | 'manual'
  document: ProjectDocument<TObject>
}

type LegacyProject<TObject> = {
  format?: string
  version?: number
  name?: string
  createdAt?: string
  objects?: TObject[]
}

const DATABASE_NAME = 'riw3d-project-storage'
const DATABASE_VERSION = 1
const PROJECT_STORE = 'projects'
const RECOVERY_STORE = 'recovery'
const MAX_RECOVERY_SNAPSHOTS = 20

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'))
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB is not available in this browser'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(PROJECT_STORE)) {
        database.createObjectStore(PROJECT_STORE, { keyPath: 'id' })
      }
      if (!database.objectStoreNames.contains(RECOVERY_STORE)) {
        const store = database.createObjectStore(RECOVERY_STORE, { keyPath: 'id' })
        store.createIndex('projectId', 'projectId', { unique: false })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open project database'))
    request.onblocked = () => reject(new Error('Project database upgrade is blocked by another open tab'))
  })
}

export function createProjectDocument<TObject>(
  objects: TObject[],
  name = 'Untitled project',
  now = new Date().toISOString(),
): ProjectDocument<TObject> {
  const sceneId = 'scene-main'
  return {
    format: 'riw3d-project',
    version: 2,
    id: 'riw3d-active-project',
    name: name.trim().slice(0, 64) || 'Untitled project',
    createdAt: now,
    updatedAt: now,
    activeSceneId: sceneId,
    scenes: [{ id: sceneId, name: 'Scene', objects: [...objects] }],
  }
}

export function migrateLegacyProject<TObject>(
  raw: unknown,
  fallbackObjects: TObject[],
  now = new Date().toISOString(),
): ProjectDocument<TObject> {
  if (raw && typeof raw === 'object' && 'scenes' in raw) {
    const candidate = raw as Partial<ProjectDocument<TObject>>
    if (
      candidate.format === 'riw3d-project' &&
      candidate.version === 2 &&
      typeof candidate.id === 'string' &&
      typeof candidate.name === 'string' &&
      typeof candidate.createdAt === 'string' &&
      typeof candidate.updatedAt === 'string' &&
      Array.isArray(candidate.scenes) &&
      candidate.scenes.length > 0 &&
      candidate.scenes.every(scene => scene && typeof scene.id === 'string' && typeof scene.name === 'string' && Array.isArray(scene.objects)) &&
      candidate.scenes.some(scene => scene.id === candidate.activeSceneId)
    ) return candidate as ProjectDocument<TObject>
  }

  const legacy = raw && typeof raw === 'object' ? raw as LegacyProject<TObject> : null
  const objects = legacy && Array.isArray(legacy.objects) ? legacy.objects : Array.isArray(raw) ? raw as TObject[] : fallbackObjects
  const name = legacy && typeof legacy.name === 'string' ? legacy.name : 'Untitled project'
  const document = createProjectDocument(objects, name, now)
  if (legacy && typeof legacy.createdAt === 'string') document.createdAt = legacy.createdAt
  return document
}

export async function loadProjectDocument<TObject>(projectId = 'riw3d-active-project'): Promise<ProjectDocument<TObject> | null> {
  const database = await openDatabase()
  try {
    const transaction = database.transaction(PROJECT_STORE, 'readonly')
    const done = transactionDone(transaction)
    const result = await requestResult(transaction.objectStore(PROJECT_STORE).get(projectId)) as ProjectDocument<TObject> | undefined
    await done
    return result ?? null
  } finally {
    database.close()
  }
}

export async function saveProjectDocument<TObject>(document: ProjectDocument<TObject>): Promise<void> {
  const database = await openDatabase()
  try {
    const transaction = database.transaction(PROJECT_STORE, 'readwrite')
    const done = transactionDone(transaction)
    transaction.objectStore(PROJECT_STORE).put(document)
    await done
  } finally {
    database.close()
  }
}

export async function saveRecoverySnapshot<TObject>(
  document: ProjectDocument<TObject>,
  reason: RecoverySnapshot<TObject>['reason'] = 'autosave',
): Promise<RecoverySnapshot<TObject>> {
  const database = await openDatabase()
  const snapshot: RecoverySnapshot<TObject> = {
    id: `${document.id}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
    projectId: document.id,
    createdAt: new Date().toISOString(),
    reason,
    document: JSON.parse(JSON.stringify(document)) as ProjectDocument<TObject>,
  }
  try {
    const transaction = database.transaction(RECOVERY_STORE, 'readwrite')
    const done = transactionDone(transaction)
    const store = transaction.objectStore(RECOVERY_STORE)
    const existingRequest = store.index('projectId').getAll(document.id)
    existingRequest.onsuccess = () => {
      const existing = existingRequest.result as RecoverySnapshot<TObject>[]
      store.add(snapshot)
      const excess = existing.length + 1 - MAX_RECOVERY_SNAPSHOTS
      if (excess > 0) {
        existing.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        for (const old of existing.slice(0, excess)) store.delete(old.id)
      }
    }
    await done
    return snapshot
  } finally {
    database.close()
  }
}

export async function listRecoverySnapshots<TObject>(projectId = 'riw3d-active-project'): Promise<RecoverySnapshot<TObject>[]> {
  const database = await openDatabase()
  try {
    const transaction = database.transaction(RECOVERY_STORE, 'readonly')
    const done = transactionDone(transaction)
    const result = await requestResult(transaction.objectStore(RECOVERY_STORE).index('projectId').getAll(projectId)) as RecoverySnapshot<TObject>[]
    await done
    return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  } finally {
    database.close()
  }
}

export async function restoreRecoverySnapshot<TObject>(snapshotId: string): Promise<ProjectDocument<TObject> | null> {
  const database = await openDatabase()
  try {
    const transaction = database.transaction(RECOVERY_STORE, 'readonly')
    const done = transactionDone(transaction)
    const snapshot = await requestResult(transaction.objectStore(RECOVERY_STORE).get(snapshotId)) as RecoverySnapshot<TObject> | undefined
    await done
    return snapshot?.document ?? null
  } finally {
    database.close()
  }
}
