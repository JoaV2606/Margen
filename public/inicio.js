const launchPanel = document.querySelector('#local-launch')
const launchHelp = document.querySelector('#launch-help')
const launchLink = document.querySelector('#launch-link')
const app = document.querySelector('.app')
const skip = document.querySelector('.skip')

const browserMode = document.body.dataset.storage === 'browser'

if (location.protocol === 'file:' && browserMode) {
  launchHelp.textContent = 'Abre esta versión desde GitHub Pages o desde un servidor web local.'
  launchLink.hidden = true
} else if (location.protocol === 'file:') {
  const address = new URL(launchLink.href)
  if (location.hash.startsWith('#/')) address.hash = location.hash
  launchLink.href = address.href

  // An image lets the file check whether the local server is running without
  // granting the file origin access to the workspace API.
  const ready = new Image()
  ready.onload = () => location.replace(address.href)
  ready.src = new URL('api/ready.png', address).href
} else {
  launchPanel.hidden = true
  app.hidden = false
  skip.hidden = false
  async function openWorkspace() {
    const { startWorkspace } = await import('./app.js')
    const storage = browserMode ? (await import('./almacen-navegador.js')).browserBackend : undefined
    startWorkspace(storage)
  }

  openWorkspace().catch(() => {
    app.hidden = true
    skip.hidden = true
    launchPanel.hidden = false
    launchHelp.textContent = 'No se pudo cargar el editor. Vuelve a abrir Margen para recargar la aplicación.'
    launchLink.href = location.href
    launchLink.textContent = 'Recargar Margen'
  })
}
