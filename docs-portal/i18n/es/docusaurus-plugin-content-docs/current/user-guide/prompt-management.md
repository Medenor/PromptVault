---
title: Gestionar prompts
sidebar_position: 1
---

# Gestionar prompts

La página principal de PromptVault es una cuadrícula de tarjetas: cada prompt visible se muestra como una tarjeta, y el trabajo diario —crear, editar, eliminar y marcar como favorito— se realiza directamente desde esa cuadrícula.

## Orientarse en PromptVault {#finding-your-way-around}

Todas las páginas de la aplicación con la sesión iniciada muestran la misma barra superior, así que la navegación siempre está en el mismo sitio.

- **Vistas.** **Biblioteca**, **Favoritos**, **Compartidos conmigo** y **Skills** están juntos en la barra. Cada vista tiene su propia dirección (`/favorites`, `/shared` y `/skills`; la biblioteca es la página de inicio), así que puedes guardarla como marcador, abrirla en una pestaña nueva o recargar la página sin perder tu sitio. La biblioteca muestra prompts y skills juntos; las otras tres vistas muestran una parte de ella.
- **Nuevo.** El botón azul abre un menú para crear un prompt o importar un [skill](./skills.md).
- **Ajustes.** Este menú contiene **Organizar** ([**Categorías**](./categories.md) y [**Etiquetas**](./tags.md)), [**Importar/Exportar**](./import-export.md), [**Copias de seguridad**](./backups.md), **Perfil**, **Administración** (solo administradores) y **Documentación**.
- **Cuenta.** Este menú contiene la elección de idioma, **Perfil** y **Cerrar sesión**. Si la autenticación está desactivada, **Compartidos conmigo**, **Perfil** y **Cerrar sesión** no aparecen y el menú solo ofrece el idioma.
- **Pantallas pequeñas.** El botón **Menú** abre un cajón con los mismos elementos. Los controles de búsqueda y filtrado pasan a un panel **Filtros** en la parte superior de la lista.

## Crear un prompt {#creating-a-prompt}

Para crear un prompt, escribe un título y su contenido. La categoría, las etiquetas y la nota de cambios son opcionales. El primer guardado crea la versión #1 en el [historial de versiones](./versioning.md).

## Editar un prompt {#editing-a-prompt}

Cada edición guarda la siguiente versión numerada automáticamente. Usa **¿Qué cambiaste? (opcional)** para añadir una nota al historial.

## Eliminar un prompt {#deleting-a-prompt}

Eliminar un prompt es un borrado suave: el prompt se oculta de la cuadrícula, pero sus datos y todo su historial de versiones se conservan en lugar de destruirse por completo, de modo que la recuperación sigue siendo posible. Solo el propietario del prompt o un administrador pueden eliminarlo.

## Marcar como favorito {#favoriting}

Cualquier prompt puede marcarse como favorito desde su tarjeta. Abre **Favoritos** en la barra superior para ver solo los prompts que más usas. Solo el propietario del prompt puede alternar su estado de favorito — marcar como favorito es un indicador personal, no compartido.

## Filtrar y explorar {#filtering-and-browsing}

En cualquier vista, la cuadrícula puede filtrarse por [categoría](./categories.md), por [etiqueta](./tags.md) o por una consulta de [búsqueda](./search.md), y los resultados se paginan — consulta [Paginación](./pagination.md) para saber cómo funciona "Cargar más" en bibliotecas grandes.
