---
title: Versionado de prompts
sidebar_position: 1
---

# Versionado de prompts

PromptVault guarda un historial de cada prompt para que puedas ver sus cambios y restaurar una versión anterior.

## Versionado automático {#automatic-versioning}

Cada vez que guardas, PromptVault conserva una copia del prompt y asigna el siguiente número del historial, empezando por el #1. Cada versión registra la fecha, el autor y la nota de cambios.

Usa **¿Qué cambiaste? (opcional)** para explicar los cambios. Si dejas el campo vacío, se usa «Created» en el primer guardado o «Edited» en los siguientes.

Abre **Opciones avanzadas** para definir una etiqueta de versión semántica como `1.0.0`. La etiqueta actual se muestra aquí al editar el prompt. Al guardar una etiqueta inferior, se muestra un aviso.

En el menú **⋯** del panel de lectura, **Copiar con etiqueta de versión** añade la etiqueta de versión semántica al prompt copiado. Define una etiqueta en **Opciones avanzadas** para usar esta acción. Si el prompt empieza con un frontmatter que contiene `name` y `description`, como un `SKILL.md`, la etiqueta se escribe ahí como `metadata.version`. En caso contrario, se añade como comentario en la última línea.

## Ver el historial de versiones {#viewing-version-history}

Abra el historial de versiones de cualquier prompt mediante:

- El atajo de teclado `Alt+Mayús+H`
- El botón "Historial de versiones" en el editor de prompts

La ventana de historial enumera cada versión de la más reciente a la más antigua, con su mensaje de confirmación y metadatos, un cuadro de búsqueda para encontrar una versión específica y acciones rápidas para comparar o revertir.

## Comparar versiones {#comparing-versions}

Desde la ventana de historial de versiones, seleccione dos versiones cualesquiera para ver una comparación detallada de todos los campos del prompt (título, contenido, categoría, etiquetas, notas).

Los campos de texto usan resaltado de diferencias a nivel de carácter en lugar de a nivel de línea, de modo que las ediciones pequeñas — una corrección tipográfica, un cambio de puntuación, una sola palabra añadida — sean fáciles de detectar en lugar de quedar sepultadas en un muro de "línea modificada". Las inserciones aparecen resaltadas en verde, las eliminaciones tachadas en rojo, y el texto sin cambios permanece neutro.

## Revertir a una versión anterior {#reverting-to-a-previous-version}

Desde la vista de comparación o de historial, puede revertir un prompt a cualquier versión anterior. Revertir crea una **nueva** versión que contiene el contenido antiguo — no elimina el historial, por lo que la propia reversión también queda registrada y puede deshacerse revirtiendo de nuevo.

## Por qué esto importa {#why-this-matters}

Si está iterando sobre un prompt y una nueva variante rinde peor, siempre puede volver a lo que funcionaba sin tener que recordar ni volver a escribir manualmente la redacción anterior.
