import { samplePages, templates } from './plantillas.mjs'

const ids = /^[a-zA-Z0-9-]{1,64}$/
const icons = new Set(['file', 'compass', 'book', 'spark', 'pen', 'folder', 'flag', 'calendar'])
const colors = new Set(['violet', 'mint', 'rose', 'sand'])
const types = new Set(['text', 'heading', 'todo', 'bullet', 'quote', 'code', 'divider'])

export class PageError extends Error {
  constructor(message, current) {
    super(message)
    this.error = message
    if (current !== undefined) this.current = current
  }
}

function requireId(id) {
  if (typeof id !== 'string' || !ids.test(id)) throw new PageError('Identificador inválido.')
}

function findPage(read, id) {
  requireId(id)
  const page = read(id)
  if (!page) throw new PageError('La página ya no está disponible.')
  return page
}

function isArchived(read, page, excluded) {
  const seen = new Set()
  for (let parent = page; parent;) {
    if (parent.id === excluded || seen.has(parent.id)) throw new PageError('Una página no puede estar dentro de sí misma.')
    seen.add(parent.id)
    if (parent.archived) return true
    parent = parent.parent ? findPage(read, parent.parent) : null
  }
  return false
}

function setTitle(page, value, expected) {
  if (typeof value !== 'string' || value.length > 120) throw new PageError('Título inválido.')
  if (page.title !== expected && page.title !== value) throw new PageError('El título cambió en otra pestaña.', page.title)
  page.title = value
}

function changePageField(page, { field, value, expected }) {
  if (field === 'title') setTitle(page, value, expected)
  else if (field === 'favorite' && typeof value === 'boolean') page.favorite = Number(value)
  else if ((field === 'icon' && icons.has(value)) || (field === 'color' && colors.has(value))) page[field] = value
  else throw new PageError('Propiedad de página inválida.')
}

function createPage(read, { id, parent = null, template = 'blank' }, time) {
  if (!Object.hasOwn(templates, template)) throw new PageError('Plantilla inválida.')
  const existing = read(id)
  if (existing) return existing
  if (parent !== null && isArchived(read, findPage(read, parent))) throw new PageError('La página principal está en la papelera.')
  return buildPage({ ...templates[template], id, parent }, time)
}

function buildPage({ id, parent = null, title, icon, color, blocks, favorite = false }, time) {
  const content = blocks.length ? blocks : [{ type: 'text', text: '', checked: false }]
  return {
    id, parent, title, icon, color, favorite: Number(favorite), archived: 0, updated: time,
    blocks: content.map(block => ({ ...block, id: crypto.randomUUID(), page: id, checked: Number(block.checked) })),
  }
}

function validateText(text) {
  if (typeof text !== 'string' || text.length > 20000) throw new PageError('El bloque admite hasta 20 000 caracteres.')
}

function addBlock(page, { id, after, type = 'text', text = '' }) {
  validateText(text)
  if (!types.has(type)) throw new PageError('Tipo de bloque inválido.')
  if (page.blocks.some(block => block.id === id)) return
  let position = page.blocks.length
  if (after != null) {
    const anchor = page.blocks.findIndex(block => block.id === after)
    if (anchor === -1) throw new PageError('El bloque de referencia ya no existe.')
    position = anchor + 1
  }
  page.blocks.splice(position, 0, { id, page: page.id, type, text, checked: 0 })
}

function editBlock(page, { kind, id, field, value, expected, direction }) {
  const index = page.blocks.findIndex(block => block.id === id)
  if (index === -1) throw new PageError('El bloque ya no existe.')
  const block = page.blocks[index]
  if (kind === 'block.remove') {
    page.blocks.splice(index, 1)
  } else if (kind === 'block.move') {
    if (direction !== -1 && direction !== 1) throw new PageError('Dirección inválida.')
    const target = index + direction
    if (target >= 0 && target < page.blocks.length) {
      page.blocks.splice(index, 1)
      page.blocks.splice(target, 0, block)
    }
  } else if (field === 'text') {
    validateText(value)
    if (block.text !== expected && block.text !== value) throw new PageError('El texto cambió en otra pestaña.', block.text)
    block.text = value
  } else if (field === 'checked' && block.type === 'todo' && typeof value === 'boolean') {
    block.checked = Number(value)
  } else if (field === 'type' && types.has(value)) {
    block.type = value
  } else {
    throw new PageError('Propiedad de bloque inválida.')
  }
}

export function createWorkspace(time = Date.now()) {
  return {
    revision: 0,
    pages: samplePages.map((page, index) => buildPage(page, time - index * 3_600_000)),
  }
}

function actionPageId({ kind, id, page }, pages) {
  if (!kind.startsWith('block.')) return id
  if (kind === 'block.create') return page
  return pages.find(entry => entry.blocks.some(block => block.id === id))?.id
}

export function applyAction(workspace, action, time = Date.now()) {
  requireId(action.id)
  const pages = workspace.pages
  const read = id => pages.find(page => page.id === id)
  if (action.kind === 'page.create') {
    const page = createPage(read, action, time)
    if (!read(page.id)) pages.push(page)
    return
  }
  const page = findPage(read, actionPageId(action, pages))
  if (action.kind !== 'page.restore' && action.kind !== 'page.archive' && isArchived(read, page)) {
    throw new PageError('La página está en la papelera.')
  }
  switch (action.kind) {
    case 'page.update':
      changePageField(page, action)
      break
    case 'page.move': {
      const { parent = null } = action
      if (parent !== null && isArchived(read, findPage(read, parent), page.id)) {
        throw new PageError('La página de destino está en la papelera.')
      }
      page.parent = parent
      break
    }
    case 'page.archive':
      page.archived = 1
      break
    case 'page.restore':
      if (page.parent && isArchived(read, findPage(read, page.parent))) page.parent = null
      page.archived = 0
      break
    case 'block.create':
      addBlock(page, action)
      break
    case 'block.update':
    case 'block.move':
    case 'block.remove':
      editBlock(page, action)
      break
    default:
      throw new PageError('Acción desconocida.')
  }
  page.updated = time
}
