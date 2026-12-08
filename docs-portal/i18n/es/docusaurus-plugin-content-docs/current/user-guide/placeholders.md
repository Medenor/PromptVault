---
title: Marcadores de posición
sidebar_position: 4
---

# Marcadores de posición

Los marcadores de posición convierten un prompt estático en una plantilla reutilizable: escribe un token entre corchetes como `[DURATION]` o entre llaves como `{DURATION}` en cualquier parte del contenido de un prompt, y el panel de lectura te ofrece un campo para rellenarlo antes de copiar el prompt.

## Sintaxis reconocida {#recognized-syntax}

El nombre de un marcador de posición debe tener 2 o más caracteres formados por letras mayúsculas, dígitos, guiones bajos o espacios — por ejemplo `[DURATION]`, `[TYPE OF PRESENTATION]` o `{MAX_RETRIES}`. Los tokens en minúsculas, con mayúsculas y minúsculas mezcladas, o con guiones (como `[Duration]` o `[YYYY-MM-DD]`) **no** se reconocen como marcadores de posición y se dejan como texto sin más, al igual que los corchetes sueltos que no forman un par bien emparejado.

`[DURATION]` y `{DURATION}` se tratan como dos marcadores de posición distintos, aunque compartan nombre — la sintaxis de corchetes y la de llaves no se fusionan.

## Rellenar valores al copiar {#filling-in-values-on-copy}

Cuando un prompt contiene marcadores de posición, el panel de lectura muestra encima del texto un apartado de relleno con un campo por cada marcador distinto. Si el mismo marcador aparece varias veces, sigue recibiendo un único campo — el valor introducido reemplaza cada aparición. El texto se actualiza mientras escribes: los marcadores pendientes se resaltan en ámbar y los valores rellenados en azul. **Copiar** copia exactamente el texto que ves. El token de un campo en blanco se copia sin cambios, en su forma original.

Los prompts sin marcadores de posición no tienen ese apartado y se copian al instante. Los valores nunca se guardan y se borran al seleccionar otro prompt.

## Los marcadores de posición en el resto de PromptVault {#placeholders-elsewhere-in-promptvault}

Fuera del panel de lectura, un token de marcador de posición se trata como texto ordinario en todos los demás lugares: el [historial de versiones](./versioning.md) guarda el contenido bruto de cada versión con los tokens intactos, la [búsqueda](./search.md) y el filtrado por categoría/etiqueta tratan el texto del marcador de posición como cualquier otro texto, y el contenido [exportado](./import-export.md) contiene los tokens originales, sin sustituir. Las vistas de historial de versiones y de comparación son de solo lectura y nunca ofrecen campos de relleno — para copiar una versión anterior con valores rellenados, primero revierte a ella y luego usa la acción de Copiar habitual.
