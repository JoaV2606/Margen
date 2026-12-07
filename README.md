# Margen

Margen es un proyecto personal inspirado en Notion. Puedes escribir notas con un editor por bloques, organizar páginas y subpáginas, y llevar el seguimiento de tus tareas. La interfaz está en español e incluye un panel de inicio, portadas de color y tres plantillas. La versión local guarda los datos en SQLite. La demo web los guarda en el navegador.

## Abrir en Windows

1. Con Node.js 24 o superior instalado, abre **iniciar.cmd** con doble clic.
2. La aplicación se abrirá en [http://127.0.0.1:3210](http://127.0.0.1:3210).
3. Deja abierta la ventana del servidor mientras usas Margen. Si ya está en marcha, **iniciar.cmd** vuelve a abrirlo en el navegador.

También puedes ejecutar `npm start` o `node server.mjs` en la carpeta y abrir la dirección anterior. El proyecto usa JavaScript y SQLite incluidos en Node.js. Puedes iniciarlo directamente, sin instalar paquetes.

Si abres `public/index.html` desde el explorador de archivos, verás una pantalla para abrir la aplicación local. Con el servidor en marcha, esa pantalla te lleva al editor. Puedes guardar la dirección del editor como marcador.

## Usar Margen

- **Nueva página** abre las plantillas. En el menú de cada página puedes crear una subpágina, cambiar su ubicación, exportarla como Markdown y enviarla a la papelera.
- Dentro de un bloque vacío, pulsa **/** para elegir su tipo. Pulsa **Enter** para agregar un bloque debajo o **Mayús + Enter** para insertar un salto de línea. En los bloques de código, **Enter** inserta un salto de línea.
- Selecciona texto y pulsa **Ctrl + B** o **Ctrl + I** para aplicar negrita o cursiva. En Mac usa **Cmd**. El editor muestra el texto con formato cuando sales del bloque.
- Usa **Ctrl + K** para buscar tanto en títulos como en contenido. La estrella agrega la página a **Favoritos**.
- Las casillas insertadas como bloques aparecen en la vista **Tareas**. Puedes marcarlas desde la página o desde dicha vista.
- Abre la misma página en dos pestañas para ver los cambios guardados. Si ambas editan el mismo texto antes de recibir el cambio, Margen te permite elegir una versión. La versión local también muestra qué bloque está editando la otra pestaña.

## Publicar la demo en GitHub Pages

1. Sube el proyecto a la rama `main` de tu repositorio.
2. En **Settings → Pages**, selecciona **GitHub Actions** como fuente.
3. En **Actions**, abre **Publicar Margen** y elige **Run workflow**. Los siguientes cambios en `main` se desplegarán automáticamente.
4. Copia la URL de **Settings → Pages** para compartir la demo.

`npm run pages:build` genera la versión estática en `dist-pages/`. Para probarla, sirve esa carpeta por HTTP en localhost o en un sitio HTTPS. Con Python, por ejemplo, ejecuta `python -m http.server 8080 --directory dist-pages` y abre [http://localhost:8080](http://localhost:8080).

La demo empieza con páginas de ejemplo. Los cambios se guardan con IndexedDB en el navegador que estás usando y se actualizan entre pestañas abiertas en el mismo navegador. Cada navegador tiene sus propios datos. Si borras los datos del sitio, perderás los cambios guardados allí. Puedes exportar tus páginas en Markdown desde el menú de cada página.

## Datos locales

Las páginas se guardan en `data/margen.sqlite` y los datos de ejemplo se cargan al primer inicio. Para llevar tus datos a otra copia, detén primero el servidor y copia la carpeta `data`. La carpeta se excluye de Git. Envía las páginas de ejemplo a la papelera para empezar con un espacio vacío.

El servidor escucha solo en el equipo donde se ejecuta. La sincronización funciona entre pestañas del mismo equipo. Esta versión está pensada para uso personal local.

## Referencias

- El [tutorial de Code With Antonio](https://www.youtube.com/watch?v=0OaDyjB9Ib8) sirvió de referencia para las páginas anidadas, la edición por bloques y la papelera.
- El [tutorial de Web Prodigies](https://www.youtube.com/watch?v=A3l6YYkXzzg) sirvió de referencia para la presencia y la sincronización en tiempo real.

## Identidad visual

El [logo principal](public/assets/margen-logo.png) representa una M hecha con un pliego. La [variante clara](public/assets/margen-logo-claro.png) usa la misma silueta en la barra lateral y el [icono](public/assets/margen-icono.png) se usa en la pestaña del navegador. La [fotografía de cuadernos](public/assets/cuadernos.webp) aparece en el inicio y la [textura de papel](public/assets/papel.webp) se tiñe según el color de cada portada.

Los títulos usan [Instrument Serif](https://github.com/google/fonts/tree/main/ofl/instrumentserif) y la interfaz usa [DM Sans](https://github.com/google/fonts/tree/main/ofl/dmsans). Las fuentes se cargan desde el proyecto e incluyen sus licencias [Instrument Serif](public/assets/Instrument-Serif-OFL.txt) y [DM Sans](public/assets/DM-Sans-OFL.txt).

Las imágenes se crearon con el generador de imágenes integrado. Estos son los prompts de los recursos seleccionados.

<details>
<summary>Logo principal</summary>

```text
Use case: logo-brand. Design one polished standalone emblem for Margen, a Spanish notes and projects workspace. A single folded sheet of paper forming an abstract capital M through bold angular folds, with a clean book-spine hint. Flat graphic mark, rich aubergine #2c1949 on the main shape and medium violet #8056c8 on one simple plane. Compact square silhouette, centered, fills 82% of the canvas with clear padding, crisp clean edges and enough contrast and simplicity to read as a tiny app icon. True transparent background. No text, no words, no rendered letter beside the emblem, no circular badge, no grain, no shadow, no mockup. Generate square.
```

</details>

<details>
<summary>Variante clara</summary>

```text
Use case: logo-brand. Produce a flat monochrome light-on-dark version of the attached Margen paper M silhouette. Treat the reference shape as a hard-edged stencil. Fill only that silhouette with a single solid pale lavender color #E9D8FF. Preserve the slim book spine cutout as empty space. Every pixel outside the flat silhouette and inside the cutout must be fully transparent alpha zero, all interior pixels solid. A tiny app icon needs sharp vector-like edges and a completely clean background. No mist, no glow, no shadow, no halo, no texture, no text, no color outside the shape.
```

</details>

<details>
<summary>Fotografía de inicio</summary>

```text
Use case: photorealistic-natural. Landscape 3:2 editorial still-life photograph for the welcome panel of Margen, a refined Spanish notes workspace. A tactile open off-white notebook with blank subtly ruled pages, lying at a natural diagonal over a closed aubergine cloth notebook, with a slim lilac pencil on the right. Warm directional daylight from the upper right makes soft long diagonal shadows on a pale lavender studio tabletop. Overhead composition, sparse, premium independent stationery brand, believable paper texture and binding, slightly analog feel. Place objects and strongest contrast toward the right side; left side quietly transitions into light lavender negative space because the website will overlay heading on the left. Full bleed, crisp photographed materials. No words, no letters, no glyphs, no hands, no logos.
```

</details>

<details>
<summary>Textura de portada</summary>

```text
Use case: stylized-concept. A landscape minimalist editorial background texture for page cover strips in Margen. Macro composition of overlapping curved folds of blank heavy ivory paper, lightly textured with fine grain. Large calm shapes layered diagonally from bottom left to top right, photographed from above with restrained soft gray shadow to show depth. Neutral near-white throughout so a website can tint it in lavender, jade, blush and sand. Edge-to-edge, no border, no objects beyond folded sheets, no text, no illustration symbols, no color cast.
```

</details>

