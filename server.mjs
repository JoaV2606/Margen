import { randomUUID } from 'node:crypto'
import { readFileSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname } from 'node:path'
import { spawn } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { samplePages, templates } from './plantillas.mjs'

const databasePath = process.env.MARGEN_DB || fileURLToPath(new URL('./data/margen.sqlite', import.meta.url))
if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true })
const db = new DatabaseSync(databasePath)
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 3000;
  CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS pages (
    id TEXT PRIMARY KEY, parent TEXT REFERENCES pages(id), title TEXT NOT NULL,
    icon TEXT NOT NULL, color TEXT NOT NULL, favorite INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS blocks (
    id TEXT PRIMARY KEY, page TEXT NOT NULL REFERENCES pages(id), position INTEGER NOT NULL,
    type TEXT NOT NULL, text TEXT NOT NULL, checked INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS blocks_page_position ON blocks(page, position);
`)

const now = () => Date.now()
const icons = new Set(['file', 'compass', 'book', 'spark', 'pen', 'folder', 'flag', 'calendar'])
const colors = new Set(['violet', 'mint', 'rose', 'sand'])
const types = new Set(['text', 'heading', 'todo', 'bullet', 'quote', 'code', 'divider'])
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(value)
const pageRow = db.prepare('SELECT * FROM pages WHERE id = ?')
const blockRow = db.prepare('SELECT * FROM blocks WHERE id = ?')
const pageBlocks = db.prepare('SELECT * FROM blocks WHERE page = ? ORDER BY position, id')
const insertPage = db.prepare('INSERT INTO pages (id, parent, title, icon, color, favorite, updated) VALUES (?, ?, ?, ?, ?, ?, ?)')
const insertBlock = db.prepare('INSERT INTO blocks (id, page, position, type, text, checked) VALUES (?, ?, ?, ?, ?, ?)')
const touch = db.prepare('UPDATE pages SET updated = ? WHERE id = ?')
const getRevision = db.prepare('SELECT revision FROM workspace WHERE id = 1')

function transaction(work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function addPage({ id, parent = null, title, icon, color, favorite = false, blocks }, updated) {
  insertPage.run(id, parent, title, icon, color, Number(favorite), updated)
  const initial = blocks.length ? blocks : [{ type: 'text', text: '', checked: false }]
  initial.forEach((block, position) => {
    insertBlock.run(randomUUID(), id, position, block.type, block.text, Number(block.checked))
  })
}

transaction(() => {
  if (!getRevision.get()) {
    db.exec('INSERT INTO workspace (id, revision) VALUES (1, 0)')
    samplePages.forEach((page, index) => addPage(page, now() - index * 3_600_000))
  }
})

function snapshot() {
  const blocks = Object.groupBy(db.prepare('SELECT * FROM blocks ORDER BY page, position, id').all(), block => block.page)
  const pages = db.prepare('SELECT * FROM pages ORDER BY rowid').all()
  return { revision: getRevision.get().revision, pages: pages.map(page => ({ ...page, blocks: blocks[page.id] || [] })) }
}

class RequestError extends Error {
  constructor(message, status = 400, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

function requirePage(id, allowArchived = false) {
  if (!validId(id)) throw new RequestError('Página inválida.')
  const page = pageRow.get(id)
  if (!page) throw new RequestError('La página ya no existe.', 404)
  if (!allowArchived && pageIsArchived(id)) throw new RequestError('La página está en la papelera.', 409)
  return page
}

function requireBlock(id) {
  if (!validId(id)) throw new RequestError('Bloque inválido.')
  const block = blockRow.get(id)
  if (!block) throw new RequestError('El bloque ya no existe.', 404)
  requirePage(block.page)
  return block
}

function changePage(id, field, value, expected) {
  const page = requirePage(id)
  if (field === 'title') {
    if (typeof value !== 'string' || value.length > 120) throw new RequestError('Título inválido.')
    if (page.title !== expected && page.title !== value) throw new RequestError('El título cambió en otra pestaña.', 409, { current: page.title })
  } else if (field === 'favorite' && typeof value === 'boolean') {
    value = Number(value)
  } else if (!((field === 'icon' && icons.has(value)) || (field === 'color' && colors.has(value)))) {
    throw new RequestError('Propiedad de página inválida.')
  }
  db.prepare(`UPDATE pages SET ${field} = ?, updated = ? WHERE id = ?`).run(value, now(), id)
}

function changeBlock(id, field, value, expected) {
  const block = requireBlock(id)
  if (field === 'text') {
    if (typeof value !== 'string' || value.length > 20000) throw new RequestError('El bloque admite hasta 20 000 caracteres.')
    if (block.text !== expected && block.text !== value) throw new RequestError('El texto cambió en otra pestaña.', 409, { current: block.text })
  } else if (field === 'checked' && block.type === 'todo' && typeof value === 'boolean') {
    value = Number(value)
  } else if (field !== 'type' || !types.has(value)) {
    throw new RequestError('Propiedad de bloque inválida.')
  }
  db.prepare(`UPDATE blocks SET ${field} = ? WHERE id = ?`).run(value, id)
  touch.run(now(), block.page)
}

function addBlock({ id, page, after, type = 'text', text = '' }) {
  requirePage(page)
  if (!validId(id) || !types.has(type) || typeof text !== 'string' || text.length > 20000) {
    throw new RequestError('Bloque inválido.')
  }
  const existing = blockRow.get(id)
  if (existing?.page === page) return
  let position = pageBlocks.all(page).length
  if (after != null) {
    const anchor = requireBlock(after)
    if (anchor.page !== page) throw new RequestError('El bloque pertenece a otra página.')
    position = anchor.position + 1
  }
  db.prepare('UPDATE blocks SET position = position + 1 WHERE page = ? AND position >= ?').run(page, position)
  insertBlock.run(id, page, position, type, text, 0)
  touch.run(now(), page)
}

function moveBlock(id, direction) {
  const block = requireBlock(id)
  if (direction !== -1 && direction !== 1) throw new RequestError('Dirección inválida.')
  const neighbor = db.prepare('SELECT id, position FROM blocks WHERE page = ? AND position = ?').get(block.page, block.position + direction)
  if (!neighbor) return
  const setPosition = db.prepare('UPDATE blocks SET position = ? WHERE id = ?')
  setPosition.run(neighbor.position, id)
  setPosition.run(block.position, neighbor.id)
  touch.run(now(), block.page)
}

function movePage(id, parent) {
  requirePage(id)
  let ancestor = parent
  while (ancestor) {
    if (ancestor === id) throw new RequestError('Una página no puede estar dentro de sí misma.')
    ancestor = requirePage(ancestor).parent
  }
  db.prepare('UPDATE pages SET parent = ?, updated = ? WHERE id = ?').run(parent, now(), id)
}

function apply(action) {
  const { kind, id, field, value, expected } = action
  switch (kind) {
    case 'page.create': {
      const { parent = null, template = 'blank' } = action
      if (!validId(id) || !Object.hasOwn(templates, template)) throw new RequestError('Página inválida.')
      if (pageRow.get(id)) return
      if (parent !== null) requirePage(parent)
      addPage({ ...templates[template], id, parent }, now())
      break
    }
    case 'page.update':
      changePage(id, field, value, expected)
      break
    case 'page.move':
      movePage(id, action.parent ?? null)
      break
    case 'page.archive':
      requirePage(id, true)
      db.prepare('UPDATE pages SET archived = 1, updated = ? WHERE id = ?').run(now(), id)
      break
    case 'page.restore': {
      const page = requirePage(id, true)
      const parent = page.parent && !pageIsArchived(page.parent) ? page.parent : null
      db.prepare('UPDATE pages SET archived = 0, parent = ?, updated = ? WHERE id = ?').run(parent, now(), id)
      break
    }
    case 'block.create':
      addBlock(action)
      break
    case 'block.update':
      changeBlock(id, field, value, expected)
      break
    case 'block.move':
      moveBlock(id, action.direction)
      break
    case 'block.remove': {
      const block = requireBlock(id)
      db.prepare('DELETE FROM blocks WHERE id = ?').run(id)
      db.prepare('UPDATE blocks SET position = position - 1 WHERE page = ? AND position > ?').run(block.page, block.position)
      touch.run(now(), block.page)
      break
    }
    default:
      throw new RequestError('Acción desconocida.')
  }
}

function pageIsArchived(id) {
  for (let current = id; current;) {
    const page = pageRow.get(current)
    if (page.archived) return true
    current = page.parent
  }
  return false
}

const assetFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/inicio.js': ['inicio.js', 'text/javascript; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/icons.js': ['icons.js', 'text/javascript; charset=utf-8'],
  '/assets/margen-logo.png': ['assets/margen-logo.png', 'image/png'],
  '/assets/margen-logo-claro.png': ['assets/margen-logo-claro.png', 'image/png'],
  '/assets/margen-icono.png': ['assets/margen-icono.png', 'image/png'],
  '/assets/cuadernos.webp': ['assets/cuadernos.webp', 'image/webp'],
  '/assets/papel.webp': ['assets/papel.webp', 'image/webp'],
  '/assets/dm-sans.woff2': ['assets/dm-sans.woff2', 'font/woff2'],
  '/assets/instrument-serif.woff2': ['assets/instrument-serif.woff2', 'font/woff2'],
  '/assets/instrument-serif-italic.woff2': ['assets/instrument-serif-italic.woff2', 'font/woff2'],
}
const readyImage = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=', 'base64')
const peers = new Map()
const peerColors = ['#7750cc', '#1b806e', '#ad4c77', '#88621f', '#3374a8']
const sse = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
function broadcast(event, data) {
  for (const peer of peers.values()) sse(peer.res, event, data)
}
function sendPresence() {
  broadcast('presence', Array.from(peers, ([id, { page, block, color, label }]) => ({ id, page, block, color, label })))
}
function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}
async function readJson(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new RequestError('Se esperaba JSON.', 415)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size <= 160000) chunks.push(chunk)
  }
  if (size > 160000) throw new RequestError('La petición supera el tamaño permitido.', 413)
  try {
    const data = JSON.parse(Buffer.concat(chunks))
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {}
  throw new RequestError('JSON inválido.')
}

let peerCount = 0
const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
  try {
    const host = req.headers.host || ''
    if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host)) throw new RequestError('Host inválido.', 403)
    const url = new URL(req.url, `http://${host}`)
    if (url.origin !== `http://${host}`) throw new RequestError('Origen inválido.', 403)
    if (req.method === 'GET' && Object.hasOwn(assetFiles, url.pathname)) {
      const [file, contentType] = assetFiles[url.pathname]
      const data = readFileSync(new URL(`./public/${file}`, import.meta.url))
      res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' })
      res.end(data)
      return
    }
    if (req.method === 'GET' && url.pathname === '/api/ready.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Margen': 'ready' })
      res.end(readyImage)
      return
    }
    if (req.method === 'GET' && url.pathname === '/api/workspace') {
      sendJson(res, 200, snapshot())
      return
    }
    if (req.method === 'GET' && url.pathname === '/api/events') {
      const id = url.searchParams.get('client')
      if (!validId(id)) throw new RequestError('Sesión inválida.')
      const original = peers.get(id)
      original?.res.end()
      const index = original?.index ?? ++peerCount
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive' })
      peers.set(id, { res, index, page: null, block: null, color: peerColors[(index - 1) % peerColors.length], label: `Pestaña ${index}` })
      res.on('close', () => {
        if (peers.get(id)?.res === res) {
          peers.delete(id)
          sendPresence()
        }
      })
      sse(res, 'ready', getRevision.get())
      sendPresence()
      return
    }
    if (req.method === 'POST' && req.headers.origin && req.headers.origin !== url.origin) {
      throw new RequestError('Origen inválido.', 403)
    }
    if (req.method === 'POST' && url.pathname === '/api/presence') {
      const { client, page, block } = await readJson(req)
      const peer = peers.get(client)
      if (peer) {
        peer.page = validId(page) ? page : null
        peer.block = validId(block) ? block : null
        sendPresence()
      }
      sendJson(res, 200, {})
      return
    }
    if (req.method === 'POST' && url.pathname === '/api/actions') {
      const action = await readJson(req)
      const payload = transaction(() => {
        apply(action)
        db.exec('UPDATE workspace SET revision = revision + 1 WHERE id = 1')
        return snapshot()
      })
      sendJson(res, 200, payload)
      broadcast('change', { revision: payload.revision })
      return
    }
    throw new RequestError('Recurso no encontrado.', 404)
  } catch (error) {
    if (!(error instanceof RequestError)) console.error(error)
    if (!res.headersSent) sendJson(res, error.status || 500, { error: error.status ? error.message : 'Ocurrió un error al guardar.', ...error.details })
    else res.end()
  }
})

setInterval(() => {
  for (const { res } of peers.values()) res.write(': heartbeat\n\n')
}, 20000).unref()

const port = Number(process.env.MARGEN_PORT || 3210)
const openBrowser = process.argv.includes('--open') && process.platform === 'win32'
function announce(address) {
  console.log(`Margen está disponible en ${address}`)
  if (openBrowser) {
    const browser = spawn('cmd.exe', ['/d', '/c', 'start', '""', address], {
      windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore',
    })
    browser.on('error', error => console.error(error.message))
  }
}

server.on('error', async error => {
  if (error.code === 'EADDRINUSE' && openBrowser) {
    const address = `http://127.0.0.1:${port}`
    const response = await fetch(`${address}/api/ready.png`, { signal: AbortSignal.timeout(1500), redirect: 'error' }).catch(() => null)
    if (response?.ok && response.headers.get('x-margen') === 'ready') {
      await response.body?.cancel()
      announce(address)
      return
    }
  }
  console.error(error.code === 'EADDRINUSE' ? `El puerto ${port} está en uso. Cierra el programa que lo utiliza o cambia MARGEN_PORT.` : error.message)
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () => {
  announce(`http://127.0.0.1:${server.address().port}`)
})
