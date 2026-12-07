const block = (type, text, checked = false) => ({ type, text, checked })

export const templates = {
  blank: { title: '', icon: 'file', color: 'violet', blocks: [] },
  project: {
    title: 'Nuevo proyecto', icon: 'compass', color: 'violet',
    blocks: [
      block('heading', 'Objetivo'), block('text', 'Describe qué quieres conseguir.'),
      block('heading', 'Próximos pasos'), block('todo', 'Definir el primer paso'),
    ],
  },
  notes: {
    title: 'Apuntes', icon: 'pen', color: 'rose',
    blocks: [
      block('heading', 'Ideas principales'), block('bullet', ''),
      block('heading', 'Preguntas'), block('text', ''),
    ],
  },
}

export const samplePages = [
  {
    id: 'proyecto', title: 'Proyecto personal', icon: 'compass', color: 'violet', favorite: true,
    blocks: [
      block('text', 'Un lugar para organizar lo que quiero construir, desde los primeros bocetos hasta la entrega.'),
      block('heading', 'Próximos pasos'),
      block('todo', 'Definir el primer entregable'),
      block('todo', 'Anotar las ideas para el proyecto'),
      block('todo', 'Crear el espacio de trabajo', true),
      block('quote', 'Una buena idea merece un lugar donde crecer.'),
    ],
  },
  {
    id: 'apuntes', title: 'Apuntes de estudio', icon: 'book', color: 'mint', favorite: true,
    blocks: [
      block('text', 'Conceptos, preguntas y recursos de mis clases en un mismo lugar.'),
      block('heading', 'Esta semana'), block('todo', 'Repasar los apuntes de la semana'),
      block('bullet', 'Guardar recursos que quiero volver a consultar.'),
    ],
  },
  {
    id: 'ideas', title: 'Cuaderno de ideas', icon: 'spark', color: 'rose',
    blocks: [
      block('text', 'Ideas sueltas para cuando tenga tiempo de explorarlas.'),
      block('bullet', 'Escribir una guía breve sobre algo que acabo de aprender.'),
      block('bullet', 'Reunir mis proyectos en una sola página.'),
    ],
  },
  {
    id: 'referencias', parent: 'proyecto', title: 'Referencias', icon: 'file', color: 'violet',
    blocks: [block('text', 'Anota aquí las referencias que quieras tener a mano.')],
  },
]
