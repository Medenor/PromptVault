---
title: Paginación
sidebar_position: 8
---

# Paginación

La lista de la biblioteca carga los resultados página por página en lugar de obtener toda tu biblioteca de una vez, manteniendo rápida la carga inicial incluso con una colección grande. El tamaño de página y **Cargar más** están debajo de la última fila, y ninguno cierra el prompt que estás leyendo. Un prompt abierto por su [dirección](./prompt-management.md#linking-to-a-prompt) aparece en el panel de lectura aunque su fila esté en una página aún no cargada.

## Cargar más {#loading-more}

Cuando hay más prompts disponibles de los que muestra la página actual, un control "Cargar más" obtiene la siguiente página y la añade a lo que ya se muestra, sin perder tu posición. Una vez cargados todos los prompts, el control desaparece.

## Tamaño de página {#page-size}

Puedes elegir un tamaño de página de 25, 50 o 100 prompts; si no eliges ninguno, PromptVault carga 50 a la vez por defecto. Solicitar un tamaño de página superior a 100 se limita a 100 en lugar de rechazarse.

## Paginación y filtros {#pagination-and-filters}

Aplicar un filtro de [categoría](./categories.md) o de [etiqueta](./tags.md), o una consulta de [búsqueda](./search.md), pagina el conjunto de resultados filtrado, no tu biblioteca completa — y cambiar cualquier filtro siempre te devuelve a la primera página.
