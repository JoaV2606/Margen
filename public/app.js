import { icon } from './icons.js'

const $ = (selector, root = document) => root.querySelector(selector)
const main = $('#main')
const sidebar = $('#sidebar')
const topbar = $('#topbar')
const dialog = $('#dialog')
const dialogContent = $('#dialog-content')
const client = crypto.randomUUID()
const blockTypes = {
  text: ['Párrafo', 'text'],
  heading: ['Encabezado', 'heading'],
  todo: ['Tarea', 'square'],
  bullet: ['Viñeta', 'bullet'],
  quote: ['Cita', 'quote'],
  code: ['Código', 'code'],
  divider: ['Separador', 'divider'],
}
const pageIcons = { file: 'Documento', compass: 'Proyecto', book: 'Estudio', spark: 'Idea', pen: 'Apuntes', folder: 'Carpeta', flag: 'Meta', calendar: 'Calendario' }
const pageColors = { violet: 'Violeta', mint: 'Verde', rose: 'Rosa', sand: 'Arena' }
const viewNames = { home: 'Inicio', tasks: 'Tareas', favorites: 'Favoritos', trash: 'Papelera' }
const collapsed = new Set()
const drafts = new Map()
const markup = new WeakMap()
const number = new Intl.NumberFormat('es-PE')
const fullDate = new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })
const shortDate = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short' })
let workspace = { revision: -1, pages: [] }
let pages = new Map()
let peers = []
let online = false
let backend
let taskFilter = 'open'
let shownRoute = ''
let pendingFocus = null
let toastTimeout
let presenceTimeout
let mode = null

const safe = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character])
const title = page => page?.title.trim() || 'Sin título'
const asCaption = value => value.charAt(0).toUpperCase() + value.slice(1)
const pageHref = id => `#/page/${id}`
const pageBadge = page => `<span class="page-badge tone-${page.color}">${icon(page.icon)}</span>`
const iconButton = (symbol, label, action, attrs = '') => `<button type="button" class="icon-button" data-action="${action}" title="${label}" aria-label="${label}" ${attrs}>${icon(symbol)}</button>`
const primary = (label, action, attrs = '') => `<button type="button" class="button primary" data-action="${action}" ${attrs}>${icon('plus')}${label}</button>`
const smallKbd = 'Ctrl K'
const searchValue = value => value.normalize('NFD').replace(/\p{Mark}/gu, '').toLocaleLowerCase('es')

function route() {
  const subpath = location.hash.slice(2)
  const match = /^page\/([a-zA-Z0-9-]{1,64})$/.exec(subpath)
  if (match) return { key: subpath, page: pages.get(match[1]) }
  const key = Object.hasOwn(viewNames, subpath) ? subpath : 'home'
  return { key, page: null }
}

function archived(page) {
  for (let current = page; current; current = pages.get(current.parent)) {
    if (current.archived) return true
  }
  return false
}

const activePages = () => workspace.pages.filter(page => !archived(page))
const favorites = () => activePages().filter(page => page.favorite)
const byRecent = (a, b) => b.updated - a.updated
const allTasks = () => activePages().flatMap(page => page.blocks.filter(block => block.type === 'todo' && block.text.trim()).map(block => ({ ...block, owner: page })))

function navLink(key, symbol, label) {
  const current = route().key === key ? 'aria-current="page"' : ''
  return `<a class="nav-link" href="#/${key}" ${current}>${icon(symbol)}<span>${label}</span></a>`
}

function paint(element, html) {
  if (markup.get(element) === html) return
  const focusable = 'button, a[href], input'
  const focused = document.activeElement
  const target = [...element.querySelectorAll(focusable)].indexOf(focused)
  element.innerHTML = html
  markup.set(element, html)
  if (target !== -1) element.querySelectorAll(focusable)[target]?.focus({ preventScroll: true })
}

function paintSidebar() {
  const groups = Map.groupBy(activePages(), page => page.parent)
  const current = route().page?.id
  function tree(parent, level = 0) {
    return (groups.get(parent) || []).map(page => {
      const branch = groups.has(page.id)
      const open = !collapsed.has(page.id)
      return `<div class="tree-row" style="--level:${level}">
        ${branch ? iconButton(open ? 'down' : 'chevron', open ? 'Contraer subpáginas' : 'Expandir subpáginas', 'collapse', `data-id="${page.id}" aria-expanded="${open}"`) : '<span class="tree-spacer"></span>'}
        <a title="${safe(title(page))}" href="${pageHref(page.id)}" ${page.id === current ? 'aria-current="page"' : ''}>${icon(page.icon)}<span>${safe(title(page))}</span></a>
      </div>${branch && open ? tree(page.id, level + 1) : ''}`
    }).join('')
  }
  paint(sidebar, `
    <a class="brand" href="#/home"><span class="brand-icon"><img src="./assets/margen-logo-claro.png" width="40" height="40" alt=""></span><span>Margen</span></a>
    <div class="sidebar-scroll">
      <button class="nav-link nav-search" type="button" data-action="search">${icon('search')}<span>Buscar</span><kbd>${smallKbd}</kbd></button>
      <nav class="main-nav" aria-label="Vistas">
        ${navLink('home', 'home', 'Inicio')}
        ${navLink('tasks', 'square', 'Tareas')}
        ${navLink('favorites', 'star', 'Favoritos')}
      </nav>
      <div class="tree-label"><span>Mis páginas</span>${iconButton('plus', 'Nueva página', 'new')}</div>
      <nav class="tree" aria-label="Mis páginas">${tree(null) || '<p class="empty-tree">Aún no hay páginas.</p>'}</nav>
    </div>
    <div class="sidebar-bottom">
      ${navLink('trash', 'trash', 'Papelera')}
      <div class="profile"><span class="profile-icon">M</span><div><strong>Mi espacio</strong><span>${backend?.label || 'Espacio local'}</span></div></div>
    </div>`)
}

function paintTopbar() {
  const { key, page } = route()
  const ancestry = []
  for (let parent = pages.get(page?.parent); parent; parent = pages.get(parent.parent)) ancestry.unshift(parent)
  const active = page && !archived(page)
  paint(topbar, `
    <div class="breadcrumbs">
      ${iconButton('menu', 'Abrir navegación', 'sidebar', 'aria-controls="sidebar"')}
      <a href="#/home" aria-label="Inicio" class="breadcrumb-root">${icon(active || key !== 'home' ? 'layers' : 'home')}</a>
      ${ancestry.map(parent => `${icon('chevron')}<a class="breadcrumb-parent" href="${pageHref(parent.id)}">${safe(title(parent))}</a>`).join('')}
      ${key === 'home' ? '' : icon('chevron')}
      <span class="breadcrumb-title">${safe(active ? title(page) : (viewNames[key] || 'Página'))}</span>
    </div>
    <div class="top-actions">
      <button id="sync" class="sync" type="button" data-action="sync"></button>
      ${active ? `
        <div id="peer-list" class="peer-list" aria-label="Pestañas en esta página"></div>
        ${iconButton('star', page.favorite ? 'Quitar de favoritos' : 'Marcar como favorita', 'star', `data-id="${page.id}" aria-pressed="${Boolean(page.favorite)}"`)}
        ${iconButton('more', 'Opciones de página', 'page-menu', `data-id="${page.id}"`)}
      ` : primary('Nueva página', 'new')}
    </div>`)
  paintSync()
  paintPresence()
}

function paintSync() {
  const button = $('#sync')
  if (!button) return
  const conflict = [...drafts.values()].some(draft => draft.conflict)
  const error = [...drafts.values()].some(draft => draft.error)
  const text = conflict ? 'Resolver cambios' : error ? 'Reintentar guardado' : !online ? 'Sin conexión' : drafts.size ? 'Guardando…' : 'Guardado'
  const style = conflict || error || !online ? 'warning' : ''
  button.classList.toggle('warning', Boolean(style))
  button.disabled = !(conflict || error)
  button.title = text
  paint(button, `<span class="sync-dot"></span><span class="sync-text">${text}</span>`)
}

function paintPresence() {
  const page = route().page
  const others = peers.filter(peer => peer.id !== client && peer.page === page?.id)
  const holder = $('#peer-list')
  if (holder) {
    paint(holder, others.map(peer => `<span class="peer" title="${safe(peer.label)}" style="--peer:${peer.color}">${safe(peer.label.split(' ').at(-1))}</span>`).join(''))
    holder.hidden = !others.length
  }
  for (const node of main.querySelectorAll('[data-presence]')) {
    const active = others.filter(peer => peer.block === node.dataset.presence)
    paint(node, active.map(peer => `<span title="${safe(peer.label)} está editando" style="--peer:${peer.color}">${safe(peer.label)}</span>`).join(''))
  }
}

function cards(list) {
  return list.map(page => `<a class="page-card tone-${page.color}" href="${pageHref(page.id)}">
    <div class="card-cover" aria-hidden="true"></div>
    <div class="card-body">${pageBadge(page)}<strong>${safe(title(page))}</strong><span class="card-meta">${page.parent ? safe(title(pages.get(page.parent))) : 'Página'}</span></div>
    ${page.favorite ? icon('star', 'card-star') : ''}
  </a>`).join('')
}

function emptyState(symbol, heading, message) {
  return `<div class="empty-state"><span class="page-badge tone-violet">${icon(symbol)}</span><strong>${heading}</strong><p>${message}</p></div>`
}

function taskRow(task, showOwner = true) {
  return `<div class="task-row">
    <input type="checkbox" data-task="${task.id}" aria-label="Completar ${safe(task.text)}" ${task.checked ? 'checked' : ''}>
    <div><span class="task-text ${task.checked ? 'done' : ''}">${safe(task.text)}</span>
    ${showOwner ? `<a href="${pageHref(task.page)}">${safe(title(task.owner))}</a>` : ''}</div>
  </div>`
}

function dashboard() {
  const favs = favorites()
  const recent = activePages().sort(byRecent).slice(0, 4)
  const pending = allTasks().filter(task => !task.checked)
  return `<div class="content dashboard">
    <section class="hero">
      <div class="hero-art" aria-hidden="true"></div>
      <div class="hero-copy"><div class="date">${icon('calendar')}${asCaption(fullDate.format(new Date()))}</div>
      <h1>Tu espacio Margen</h1>
      <p>Organiza tus notas, tareas y proyectos en un solo lugar.</p>
      ${primary('Crear una página', 'new')}</div>
    </section>
    <section class="section">
      <div class="section-heading"><h2>${icon('star')} Favoritos</h2><a class="quiet-link" href="#/favorites">Ver todos</a></div>
      <div class="cards">${favs.length ? cards(favs.slice(0, 3)) : ''}<button type="button" class="add-card" data-action="new"><span>${icon('plus')}</span>Nueva página</button></div>
    </section>
    <div class="overview-grid">
      <section class="overview-panel">
        <div class="section-heading"><h2>${icon('clock')} Páginas recientes</h2></div>
        ${recent.length ? recent.map(page => `<a class="recent-row" href="${pageHref(page.id)}">${pageBadge(page)}<strong>${safe(title(page))}</strong><time datetime="${new Date(page.updated).toISOString()}">${shortDate.format(page.updated)}</time></a>`).join('') : emptyState('file', 'Aquí estarán tus páginas', 'Crea una página para empezar a escribir.')}
      </section>
      <section class="overview-panel">
        <div class="section-heading"><h2>${icon('square')} Tareas pendientes</h2><a class="quiet-link" href="#/tasks">Ver tareas</a></div>
        ${pending.length ? pending.slice(0, 4).map(task => taskRow(task)).join('') : emptyState('check', 'Estás al día', 'Las tareas que agregues en tus páginas aparecerán aquí.')}
      </section>
    </div>
  </div>`
}

function listing(key) {
  if (key === 'favorites') {
    const list = favorites()
    return `<div class="content listing"><h1>Favoritos</h1><p class="view-description">Tus páginas importantes, siempre a mano.</p>
      ${list.length ? `<div class="cards favorite-grid">${cards(list)}</div>` : emptyState('star', 'Todavía no tienes favoritos', 'Abre una página y pulsa la estrella para guardarla aquí.')}</div>`
  }
  if (key === 'tasks') {
    const tasks = allTasks()
    const open = tasks.filter(task => !task.checked)
    const closed = tasks.filter(task => task.checked)
    const filtered = taskFilter === 'open' ? open : taskFilter === 'done' ? closed : tasks
    return `<div class="content listing"><h1>Tareas</h1><p class="view-description">Todas las listas de tus páginas, en un solo lugar.</p>
      <div class="tabs" aria-label="Filtrar tareas">${[['open', 'Pendientes', open.length], ['done', 'Completadas', closed.length], ['all', 'Todas', tasks.length]].map(([value, label, count]) =>
        `<button type="button" data-action="filter" data-filter="${value}" aria-pressed="${taskFilter === value}">${label} <span>${number.format(count)}</span></button>`).join('')}</div>
      <div class="overview-panel">${filtered.length ? filtered.map(task => taskRow(task)).join('') : emptyState('check', 'No hay tareas en esta vista', 'Agrega una tarea dentro de cualquier página.')}</div></div>`
  }
  const list = workspace.pages.filter(page => page.archived).sort(byRecent)
  return `<div class="content listing"><h1>Papelera</h1><p class="view-description">Aquí puedes recuperar las páginas que hayas enviado a la papelera.</p>
    <div class="overview-panel">${list.length ? list.map(page => `<div class="recent-row">${pageBadge(page)}<strong>${safe(title(page))}</strong><button type="button" class="button quiet" data-action="restore" data-id="${page.id}">${icon('undo')} Restaurar</button></div>`).join('') : emptyState('trash', 'La papelera está vacía', 'Las páginas archivadas aparecerán aquí.')}</div></div>`
}

function documentView() {
  return `<div class="content document">
    <div id="document-cover"></div>
    <div class="document-content">
      <div id="document-sign"></div>
      <label class="sr-only" for="page-title">Título de la página</label>
      <textarea id="page-title" class="page-title-input grow" rows="1" maxlength="120" data-editor="title" placeholder="Sin título" spellcheck="false"></textarea>
      <div id="document-properties"></div>
      <div id="child-pages"></div>
      <div id="blocks"></div>
      <button class="button quiet append-block" type="button" data-action="block-add-end">${icon('plus')} Añadir bloque</button>
    </div>
  </div>`
}

function syncEditor(element, stored, key) {
  if (!drafts.has(key) && element.value !== stored) element.value = stored
  resize(element)
}

function resize(element) {
  element.style.height = '0px'
  element.style.height = `${element.scrollHeight + 2}px`
}

function inlinePreview(value) {
  const parts = value.split(/(\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g)
  return parts.map((part, index) => {
    if (index % 2 === 0) return safe(part)
    if (part.startsWith('**')) return `<strong>${safe(part.slice(2, -2))}</strong>`
    if (part.startsWith('*')) return `<em>${safe(part.slice(1, -1))}</em>`
    return `<code>${safe(part.slice(1, -1))}</code>`
  }).join('')
}

function blockNode(block) {
  const row = document.createElement('div')
  row.dataset.block = block.id
  return row
}

function renderBlock(row, block) {
  const [label] = blockTypes[block.type]
  row.className = `block block-${block.type}${block.type === 'todo' && block.checked ? ' is-checked' : ''}`
  if (row.dataset.type !== block.type) {
    row.dataset.type = block.type
    row.innerHTML = `
      <div class="block-controls">
        ${iconButton('plus', 'Insertar bloque debajo', 'block-add', `data-id="${block.id}"`)}
        ${iconButton('grip', 'Opciones del bloque', 'block-menu', `data-id="${block.id}"`)}
      </div>
      ${block.type === 'todo' ? `<input type="checkbox" data-task="${block.id}" aria-label="Completar tarea">` : ''}
      ${block.type === 'bullet' ? '<span class="bullet-mark" aria-hidden="true">•</span>' : ''}
      ${block.type === 'divider' ? '<hr>' : `<div class="block-field"><textarea class="grow block-input" data-editor="block" data-id="${block.id}" maxlength="20000" rows="1" aria-label="${label}" placeholder="${block.type === 'text' ? 'Escribe o pulsa / para ver los bloques' : label}" ${block.type === 'code' ? 'spellcheck="false"' : ''}></textarea><div class="read-block" aria-hidden="true"></div></div>`}
      <div class="block-presence" data-presence="${block.id}"></div>`
  }
  const check = $('input[type=checkbox]', row)
  if (check) check.checked = Boolean(block.checked)
  const field = $('.block-input', row)
  if (field) {
    syncEditor(field, block.text, `block:${block.id}`)
    const preview = block.type !== 'code' && /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|\x60[^\x60\n]+\x60)/.test(field.value)
    row.classList.toggle('has-preview', preview)
    paint($('.read-block', row), preview ? inlinePreview(field.value) : '')
  }
}

function paintDocument(page) {
  if (!$('#document-cover')) main.innerHTML = documentView()
  paint($('#document-cover'), `<div class="document-cover tone-${page.color}">${iconButton('layers', 'Cambiar color de portada', 'appearance', `data-id="${page.id}"`)}</div>`)
  paint($('#document-sign'), `<button class="document-icon" type="button" data-action="appearance" data-id="${page.id}" title="Cambiar ícono" aria-label="Cambiar ícono">${pageBadge(page)}</button>`)
  const field = $('#page-title')
  field.dataset.id = page.id
  syncEditor(field, page.title, `title:${page.id}`)
  const blockCount = page.blocks.filter(block => block.text.trim() || block.type === 'divider').length
  paint($('#document-properties'), `<div class="properties"><span>${icon('clock')} Editado el ${shortDate.format(page.updated)}</span><span>${icon('layers')} ${number.format(blockCount)} ${blockCount === 1 ? 'bloque' : 'bloques'}</span></div>`)
  const children = activePages().filter(child => child.parent === page.id)
  paint($('#child-pages'), children.length ? `<nav class="child-pages" aria-label="Subpáginas">${children.map(child => `<a href="${pageHref(child.id)}">${icon(child.icon)}${safe(title(child))}</a>`).join('')}</nav>` : '')
  const list = $('#blocks')
  const existing = new Map([...list.children].map(row => [row.dataset.block, row]))
  let cursor = list.firstElementChild
  for (const block of page.blocks) {
    const row = existing.get(block.id) || blockNode(block)
    existing.delete(block.id)
    if (row !== cursor) list.insertBefore(row, cursor)
    renderBlock(row, block)
    cursor = row.nextElementSibling
  }
  for (const row of existing.values()) row.remove()
}

function render() {
  if (workspace.revision < 0) return
  const { key, page } = route()
  if (shownRoute !== key) {
    shownRoute = key
    main.innerHTML = ''
    markup.delete(main)
    main.removeAttribute('aria-busy')
    window.scrollTo(0, 0)
    sendPresence()
  }
  paintSidebar()
  if (page && !archived(page)) paintDocument(page)
  else if (key === 'home') paint(main, dashboard())
  else if (Object.hasOwn(viewNames, key)) paint(main, listing(key))
  else paint(main, `<div class="content listing"><h1>Página no disponible</h1><p class="view-description">Si está archivada, puedes recuperarla desde la papelera.</p><a class="button quiet" href="#/trash">${icon('trash')} Ir a papelera</a></div>`)
  paintTopbar()
  if (mode?.kind === 'search') paintResults()
  focusPending()
  document.title = `${page ? title(page) : (viewNames[key] || 'Página')} · Margen`
}

function adopt(next) {
  if (next.revision < workspace.revision) return
  workspace = next
  pages = new Map(next.pages.map(page => [page.id, page]))
  render()
}

async function request(path, data) {
  const response = await fetch(path, data === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error), result)
  return result
}

async function refresh() {
  try {
    adopt(await backend.read())
  } catch {
    if (workspace.revision < 0) {
      main.removeAttribute('aria-busy')
      main.innerHTML = `<div class="content listing"><h1>Margen no está disponible</h1><p>${safe(backend.loadHelp || 'Comprueba que el servidor sigue abierto.')}</p><button class="button quiet" type="button" data-action="refresh">Reintentar</button></div>`
    }
  }
}

async function mutation(action) {
  try {
    adopt(await backend.mutate(action))
    return true
  } catch (error) {
    toast(error.error || 'No se guardó el cambio. Vuelve a intentarlo.')
    refresh()
    return false
  }
}

function toast(message) {
  const node = $('#toast')
  node.textContent = message
  node.hidden = false
  clearTimeout(toastTimeout)
  toastTimeout = setTimeout(() => { node.hidden = true }, 4000)
}

function editorValue(field, id) {
  if (field === 'title') return pages.get(id)?.title
  return workspace.pages.flatMap(page => page.blocks).find(block => block.id === id)?.text
}

function queueEdit(element) {
  const field = element.dataset.editor
  const id = element.dataset.id
  const key = `${field}:${id}`
  const original = editorValue(field, id)
  if (!drafts.has(key) && element.value === original) return
  const draft = drafts.get(key) || { field, id, expected: original }
  draft.value = element.value
  drafts.set(key, draft)
  clearTimeout(draft.timer)
  draft.timer = setTimeout(() => save(key), 300)
  paintSync()
}

async function save(key) {
  const draft = drafts.get(key)
  if (!draft || draft.conflict || draft.sending) return
  draft.sending = true
  draft.error = false
  const value = draft.value
  const isTitle = draft.field === 'title'
  const action = { kind: isTitle ? 'page.update' : 'block.update', id: draft.id, field: isTitle ? 'title' : 'text', value, expected: draft.expected }
  try {
    const result = await backend.mutate(action)
    draft.expected = value
    if (draft.value === value) drafts.delete(key)
    adopt(result)
  } catch (error) {
    if (Object.hasOwn(error, 'current')) {
      draft.conflict = { text: error.current }
      toast('Otra pestaña editó el mismo texto. Puedes elegir qué versión guardar.')
      refresh()
    } else {
      draft.error = true
      toast(error.error || 'Se perdió la conexión. Tu cambio sigue en esta pestaña.')
    }
  } finally {
    draft.sending = false
    paintSync()
    if (drafts.has(key) && draft.value !== value && !draft.conflict && !draft.error) save(key)
  }
}

function flush(element) {
  if (element.matches?.('[data-editor]')) save(`${element.dataset.editor}:${element.dataset.id}`)
}

function sendPresence(block = null) {
  if (!backend?.presence) return
  clearTimeout(presenceTimeout)
  presenceTimeout = setTimeout(() => backend.presence({ page: route().page?.id, block }).catch(() => {}), 80)
}

function openDialog(kind, html, meta = {}) {
  mode = { kind, ...meta }
  const update = dialog.open
  dialogContent.innerHTML = html
  const heading = $('h2', dialogContent)
  if (heading) {
    heading.id = 'dialog-title'
    dialog.setAttribute('aria-labelledby', heading.id)
  } else {
    dialog.removeAttribute('aria-labelledby')
  }
  if (!update) dialog.showModal()
  else $('input, select, button', dialogContent)?.focus()
}

const dialogTitle = text => `<div class="dialog-head"><h2>${text}</h2>${iconButton('close', 'Cerrar', 'close')}</div>`
const option = (symbol, text, action, attrs = '', extra = '') => `<button class="dialog-option" type="button" data-action="${action}" ${attrs}>${icon(symbol)}<span>${text}${extra ? `<small>${extra}</small>` : ''}</span></button>`

function openSearch() {
  openDialog('search', `${dialogTitle('Buscar')}<label class="search-field">${icon('search')}<input id="search-input" type="search" placeholder="Buscar en títulos y contenido" aria-label="Buscar en títulos y contenido"></label><div id="search-results" class="dialog-list"></div>`)
  $('#search-input').focus()
  paintResults()
}

function paintResults() {
  const field = $('#search-input')
  if (!field) return
  const query = searchValue(field.value.trim())
  const list = activePages().filter(page => !query || [page.title, ...page.blocks.map(block => block.text)].some(value => searchValue(value).includes(query))).sort(byRecent).slice(0, 10)
  const html = list.map(page => {
    const match = query && !searchValue(page.title).includes(query) && page.blocks.find(block => searchValue(block.text).includes(query))
    return `<a class="dialog-option search-result" href="${pageHref(page.id)}">${pageBadge(page)}<span>${safe(title(page))}${match ? `<small>${safe(match.text.slice(0, 110))}</small>` : ''}</span></a>`
  }).join('')
  paint($('#search-results'), html || '<p class="dialog-empty">No encontramos páginas con ese texto.</p>')
}

function openNew(parent) {
  openDialog('new', `${dialogTitle(parent ? 'Nueva subpágina' : 'Nueva página')}
    <div class="dialog-list">
      ${option('file', 'Página en blanco', 'create', 'data-template="blank"', 'Empieza con una página vacía')}
      ${option('compass', 'Proyecto', 'create', 'data-template="project"', 'Objetivo y próximos pasos')}
      ${option('pen', 'Apuntes', 'create', 'data-template="notes"', 'Ideas principales y preguntas')}
    </div>`, { parent })
}

function openPageMenu(id) {
  openDialog('page', `${dialogTitle('Opciones de página')}<div class="dialog-list">
    ${option('plus', 'Crear subpágina', 'new-child', `data-id="${id}"`)}
    ${option('folder', 'Mover a otra página', 'move-page', `data-id="${id}"`)}
    ${option('layers', 'Cambiar apariencia', 'appearance', `data-id="${id}"`)}
    ${option('download', 'Descargar Markdown', 'export', `data-id="${id}"`)}
    ${option('trash', 'Enviar a la papelera', 'archive', `data-id="${id}"`)}
  </div>`)
}

function openAppearance(id) {
  const page = pages.get(id)
  openDialog('appearance', `${dialogTitle('Apariencia')}<p class="dialog-label">Ícono</p><div class="swatches">
    ${Object.entries(pageIcons).map(([value, label]) => iconButton(value, label, 'page-style', `data-id="${id}" data-field="icon" data-value="${value}" aria-pressed="${page.icon === value}"`)).join('')}
    </div><p class="dialog-label">Color de portada</p><div class="swatches">
    ${Object.entries(pageColors).map(([value, label]) => `<button class="swatch tone-${value}" type="button" data-action="page-style" data-id="${id}" data-field="color" data-value="${value}" aria-label="${label}" title="${label}" aria-pressed="${page.color === value}"></button>`).join('')}
  </div>`)
}

function openMove(id) {
  const page = pages.get(id)
  const available = activePages().filter(candidate => {
    for (let item = candidate; item; item = pages.get(item.parent)) {
      if (item.id === id) return false
    }
    return true
  })
  openDialog('move', `${dialogTitle('Mover página')}<form id="move-form" data-id="${id}">
    <label for="move-parent" class="dialog-label">Ubicación</label>
    <select id="move-parent"><option value="">Mis páginas</option>${available.map(candidate => `<option value="${candidate.id}" ${candidate.id === page.parent ? 'selected' : ''}>${safe(title(candidate))}</option>`).join('')}</select>
    <button class="button primary" type="submit">Mover página</button>
  </form>`)
}

function openBlocks(kind, id, pick = false) {
  openDialog(kind, `${dialogTitle(pick ? 'Elegir bloque' : 'Opciones del bloque')}<div class="dialog-list">
    ${Object.entries(blockTypes).map(([type, [label, symbol]]) => option(symbol, label, 'block-type', `data-type="${type}"`)).join('')}
    ${pick ? '' : `<div class="dialog-divider"></div>
      ${option('up', 'Mover arriba', 'block-order', `data-id="${id}" data-direction="-1"`)}
      ${option('down', 'Mover abajo', 'block-order', `data-id="${id}" data-direction="1"`)}
      ${option('trash', 'Eliminar bloque', 'block-remove', `data-id="${id}"`)}`}
    </div>`, { id })
}

function openConflict() {
  const entry = [...drafts].find(([, draft]) => draft.conflict)
  if (!entry) {
    for (const [key, draft] of drafts) if (draft.error) save(key)
    return
  }
  const [key, draft] = entry
  openDialog('conflict', `${dialogTitle('Dos versiones del texto')}
    <div class="conflict"><strong>Tu versión</strong><p>${safe(draft.value)}</p></div>
    <div class="conflict"><strong>Versión de la otra pestaña</strong><p>${safe(draft.conflict.text)}</p></div>
    <div class="dialog-buttons"><button class="button quiet" type="button" data-action="remote">Usar la otra versión</button>
    <button class="button primary" type="button" data-action="mine">Guardar mi versión</button></div>`, { key })
}

function downloadPage(id) {
  const page = pages.get(id)
  const formats = {
    text: text => text, heading: text => `## ${text}`, bullet: text => `- ${text}`,
    todo: (text, checked) => `- [${checked ? 'x' : ' '}] ${text}`,
    quote: text => text.split('\n').map(line => `> ${line}`).join('\n'),
    divider: () => '---',
    code: text => {
      const count = Math.max(2, ...[...text.matchAll(/\x60+/g)].map(run => run[0].length)) + 1
      const fence = '\x60'.repeat(count)
      return `${fence}\n${text}\n${fence}`
    },
  }
  const currentTitle = drafts.get(`title:${id}`)?.value.trim() || title(page)
  const lines = page.blocks.map(block => formats[block.type](drafts.get(`block:${block.id}`)?.value ?? block.text, block.checked))
  const blob = new Blob([[`# ${currentTitle}`, ...lines].join('\n\n') + '\n'], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  const filename = currentTitle.replace(/[^\p{Letter}\p{Number} -]/gu, '-').trim().slice(0, 70) || 'pagina'
  link.download = `margen-${filename}.md`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function focusPending() {
  if (!pendingFocus) return
  const selector = pendingFocus === 'title' ? '#page-title' : `.block-input[data-id="${pendingFocus}"]`
  const field = $(selector)
  if (!field) return
  field.focus()
  field.select()
  pendingFocus = null
}

async function createBlock(page, after, type = 'text') {
  const id = crypto.randomUUID()
  if (type !== 'divider') pendingFocus = id
  if (!(await mutation({ kind: 'block.create', id, page, after, type }))) pendingFocus = null
}

async function changeType(kind, id, type) {
  if (kind === 'insert') {
    await createBlock(route().page.id, id, type)
    return
  }
  if (type !== 'divider') pendingFocus = id
  const value = await mutation({ kind: 'block.update', id, field: 'type', value: type })
  if (!value) pendingFocus = null
}

document.addEventListener('click', async event => {
  if (event.target.closest('.skip')) {
    event.preventDefault()
    main.focus()
    return
  }
  const node = event.target.closest('[data-action], a[href^="#/"]')
  if (!node) return
  if (node.matches('a')) {
    if (dialog.open) dialog.close()
    document.body.classList.remove('nav-open')
    return
  }
  const { action, id, field, value, template, filter, type, direction } = node.dataset
  const page = pages.get(id)
  switch (action) {
    case 'sidebar':
      document.body.classList.toggle('nav-open')
      break
    case 'search': openSearch(); break
    case 'refresh': refresh(); break
    case 'close': dialog.close(); break
    case 'collapse':
      if (collapsed.has(id)) collapsed.delete(id)
      else collapsed.add(id)
      paintSidebar()
      break
    case 'new': openNew(null); break
    case 'new-child': openNew(id); break
    case 'create': {
      const parent = mode.parent
      const next = crypto.randomUUID()
      dialog.close()
      if (await mutation({ kind: 'page.create', id: next, parent, template })) {
        collapsed.delete(parent)
        document.body.classList.remove('nav-open')
        pendingFocus = 'title'
        location.hash = pageHref(next)
      }
      break
    }
    case 'star': await mutation({ kind: 'page.update', id, field: 'favorite', value: !page.favorite }); break
    case 'page-menu': openPageMenu(id); break
    case 'appearance': openAppearance(id); break
    case 'page-style':
      if (await mutation({ kind: 'page.update', id, field, value })) {
        for (const choice of dialogContent.querySelectorAll(`[data-field="${field}"]`)) {
          choice.setAttribute('aria-pressed', String(choice.dataset.value === value))
        }
      }
      break
    case 'move-page': openMove(id); break
    case 'export':
      downloadPage(id)
      dialog.close()
      break
    case 'archive':
      dialog.close()
      if (await mutation({ kind: 'page.archive', id })) {
        location.hash = '#/home'
        toast('Página enviada a la papelera.')
      }
      break
    case 'restore':
      if (await mutation({ kind: 'page.restore', id })) toast('Página restaurada.')
      break
    case 'filter': taskFilter = filter; render(); break
    case 'block-add-end': openBlocks('insert', null, true); break
    case 'block-add': openBlocks('insert', id, true); break
    case 'block-menu': openBlocks('change', id); break
    case 'block-type': {
      const selected = mode
      dialog.close()
      await changeType(selected.kind, selected.id, type)
      break
    }
    case 'block-order':
      dialog.close()
      await mutation({ kind: 'block.move', id, direction: Number(direction) })
      break
    case 'block-remove':
      dialog.close()
      await mutation({ kind: 'block.remove', id })
      break
    case 'sync': openConflict(); break
    case 'mine':
    case 'remote': {
      const key = mode.key
      const draft = drafts.get(key)
      if (action === 'mine') {
        draft.expected = draft.conflict.text
        delete draft.conflict
        save(key)
      } else {
        drafts.delete(key)
        render()
        refresh()
      }
      dialog.close()
      break
    }
  }
})

document.addEventListener('submit', async event => {
  if (event.target.id !== 'move-form') return
  event.preventDefault()
  const parent = $('#move-parent').value || null
  if (await mutation({ kind: 'page.move', id: event.target.dataset.id, parent })) {
    dialog.close()
    toast('Página movida.')
  }
})

document.addEventListener('change', async event => {
  const checkbox = event.target
  if (!checkbox.matches('[data-task]')) return
  const checked = checkbox.checked
  if (!(await mutation({ kind: 'block.update', id: checkbox.dataset.task, field: 'checked', value: checked }))) checkbox.checked = !checked
})

document.addEventListener('input', event => {
  const field = event.target
  if (field.id === 'search-input') paintResults()
  if (!field.matches('[data-editor]')) return
  resize(field)
  queueEdit(field)
})

document.addEventListener('focusin', event => {
  if (event.target.matches('[data-editor]')) sendPresence(event.target.dataset.editor === 'block' ? event.target.dataset.id : null)
})

document.addEventListener('focusout', event => {
  if (event.target.matches('[data-editor]')) {
    flush(event.target)
    sendPresence()
  }
})

document.addEventListener('keydown', event => {
  if (!backend) return
  const field = event.target
  if (dialog.open && event.key === 'Escape') {
    event.preventDefault()
    dialog.close()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    openSearch()
    return
  }
  if (field.id === 'search-input' && event.key === 'Enter') {
    event.preventDefault()
    $('.search-result')?.click()
    return
  }
  if (!field.matches?.('[data-editor]') || event.isComposing) return
  if (field.dataset.editor === 'title' && event.key === 'Enter') {
    event.preventDefault()
    ($('.block-input') || $('.append-block'))?.focus()
    return
  }
  if (field.dataset.editor !== 'block') return
  if (event.key === '/' && field.value === '') {
    event.preventDefault()
    openBlocks('slash', field.dataset.id, true)
  } else if (event.key === 'Enter' && !event.shiftKey && field.closest('.block').dataset.type !== 'code') {
    event.preventDefault()
    flush(field)
    createBlock(route().page.id, field.dataset.id)
  } else if ((event.ctrlKey || event.metaKey) && ['b', 'i'].includes(event.key.toLowerCase())) {
    event.preventDefault()
    const marker = event.key.toLowerCase() === 'b' ? '**' : '*'
    const start = field.selectionStart
    const end = field.selectionEnd
    if (field.value.length + marker.length * 2 > field.maxLength) return
    field.setRangeText(`${marker}${field.value.slice(start, end)}${marker}`, start, end, 'end')
    if (start === end) field.setSelectionRange(start + marker.length, start + marker.length)
    resize(field)
    queueEdit(field)
  }
})

dialog.addEventListener('close', () => {
  if (!dialog.open) mode = null
})
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close() })
window.addEventListener('hashchange', render)
const resizeEditors = () => main.querySelectorAll('.grow').forEach(resize)
window.addEventListener('resize', resizeEditors)
document.fonts.addEventListener('loadingdone', resizeEditors)
window.addEventListener('beforeunload', event => {
  if (drafts.size) event.preventDefault()
})

const localBackend = {
  read: () => request('/api/workspace'),
  mutate: action => request('/api/actions', action),
  presence: active => request('/api/presence', { ...active, client }),
  subscribe({ connection, revision, presence }) {
    const stream = new EventSource(`/api/events?client=${client}`)
    stream.addEventListener('ready', () => {
      connection(true)
      refresh()
      sendPresence(document.activeElement?.dataset.editor === 'block' ? document.activeElement.dataset.id : null)
    })
    stream.addEventListener('change', event => revision(JSON.parse(event.data).revision))
    stream.addEventListener('presence', event => presence(JSON.parse(event.data)))
    stream.addEventListener('error', () => {
      connection(false)
      presence([])
    })
  },
}

export function startWorkspace(dataSource = localBackend) {
  backend = dataSource
  backend.subscribe({
    connection(isOnline) {
      online = isOnline
      paintSync()
      if (online) for (const [key, draft] of drafts) if (draft.error) save(key)
    },
    revision: revision => { if (revision > workspace.revision) refresh() },
    presence(list) {
      peers = list
      paintPresence()
    },
  })
  refresh()
}
