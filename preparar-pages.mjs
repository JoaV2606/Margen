import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises'

const source = new URL('./public/', import.meta.url)
const destination = new URL('./dist-pages/', import.meta.url)
const index = await readFile(new URL('index.html', source), 'utf8')
if (!index.includes('<body>')) throw new Error('No se encontró el inicio de la página de Margen.')

await mkdir(destination, { recursive: true })
await Promise.all([
  writeFile(new URL('index.html', destination), index.replace('<body>', '<body data-storage="browser">')),
  copyFile(new URL('./plantillas.mjs', import.meta.url), new URL('plantillas.mjs', destination)),
  cp(new URL('assets/', source), new URL('assets/', destination), { recursive: true }),
  ...['styles.css', 'inicio.js', 'app.js', 'icons.js', 'almacen-navegador.js', 'paginas-navegador.js']
    .map(file => copyFile(new URL(file, source), new URL(file, destination))),
])

console.log('Demo de Margen preparada en dist-pages/.')
