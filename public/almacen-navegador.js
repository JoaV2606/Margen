import { applyAction, createWorkspace } from './paginas-navegador.js'

const storageName = `margen:${new URL('.', import.meta.url).pathname}`
const storeName = 'workspace'
const workspaceKey = 'principal'
const updates = typeof BroadcastChannel === 'function' ? new BroadcastChannel(storageName) : null
let database
let showConnection

function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(storageName, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName).add(createWorkspace(), workspaceKey)
    }
    request.onsuccess = () => {
      const connection = request.result
      connection.onversionchange = () => {
        connection.close()
        database = undefined
      }
      resolve(connection)
    }
    request.onerror = () => reject(request.error)
  }).catch(error => {
    database = undefined
    throw error
  })
  return database
}

async function accessWorkspace(action) {
  const connection = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction(storeName, action ? 'readwrite' : 'readonly')
    const store = transaction.objectStore(storeName)
    const request = store.get(workspaceKey)
    let workspace
    let failure

    transaction.oncomplete = () => resolve(workspace)
    transaction.onabort = () => reject(failure || transaction.error)
    request.onsuccess = () => {
      try {
        workspace = request.result
        if (action) {
          applyAction(workspace, action)
          workspace.revision += 1
          store.put(workspace, workspaceKey)
        }
      } catch (error) {
        failure = error
        transaction.abort()
      }
    }
  })
}

export const browserBackend = {
  label: 'Guardado en este navegador',
  loadHelp: 'Comprueba que el navegador permite guardar datos para este sitio y vuelve a intentarlo.',
  async read() {
    try {
      const workspace = await accessWorkspace()
      showConnection(true)
      return workspace
    } catch (error) {
      showConnection(false)
      throw error
    }
  },
  async mutate(action) {
    const workspace = await accessWorkspace(action)
    updates?.postMessage(workspace.revision)
    return workspace
  },
  subscribe({ connection, revision }) {
    showConnection = connection
    updates?.addEventListener('message', event => revision(event.data))
    window.addEventListener('focus', () => revision(Infinity))
  },
}
