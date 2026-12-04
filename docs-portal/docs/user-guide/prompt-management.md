---
title: Managing Prompts
sidebar_position: 1
---

# Managing Prompts

The main PromptVault page is a card grid: every prompt you can see is shown as a card, and everyday work — creating, editing, deleting, and favoriting — happens directly from that grid.

## Finding Your Way Around {#finding-your-way-around}

Every page of the signed-in application shows the same top bar, so navigation is always in the same place.

- **Views.** **Library**, **Favorites**, **Shared with me** and **Skills** sit side by side in the bar. Each view has its own address (`/favorites`, `/shared` and `/skills`; the Library is the home page), so you can bookmark it, open it in a new tab, or reload the page and stay where you are. The Library lists prompts and skills together; the other three views show a part of it.
- **New.** The blue button opens a menu to create a prompt or import a [skill](./skills.md).
- **Settings.** This menu holds **Organize** ([**Categories**](./categories.md) and [**Tags**](./tags.md)), [**Import/Export**](./import-export.md), [**Backups**](./backups.md), **Profile**, **Admin** (administrators only) and **Documentation**.
- **Account.** This menu holds the language choice, **Profile** and **Log out**. When authentication is disabled, **Shared with me**, **Profile** and **Log out** are not shown, and the menu only offers the language.
- **Small screens.** The **Menu** button opens a drawer with the same items. The search and filter controls move into a **Filters** panel at the top of the list.

## Creating a Prompt {#creating-a-prompt}

Creating a prompt requires a title and the prompt content itself; category and tags are optional. The first save also creates the prompt's initial version, recorded with a commit message (defaulting to "Initial commit" if you don't provide one) so it shows up in that prompt's [version history](./versioning.md) from the start.

## Editing a Prompt {#editing-a-prompt}

Editing a prompt's title, content, category, or tags creates a new version rather than silently overwriting the old one — every save is tracked, and you can always look back at (or revert to) an earlier version. You choose the commit message for each edit, the same way you would for the initial creation.

## Deleting a Prompt {#deleting-a-prompt}

Deleting a prompt is a soft delete: the prompt is hidden from the grid, but its data and full version history are preserved rather than destroyed outright, so recovery stays possible. Only the prompt's owner or an admin can delete it.

## Favoriting {#favoriting}

Any prompt can be toggled as a favorite from its card. Open **Favorites** in the top bar to see just the prompts you use most. Only the prompt's owner can toggle its favorite status — favoriting is a personal marker, not a shared one.

## Filtering and Browsing {#filtering-and-browsing}

Within any view, the grid can be filtered by [category](./categories.md), by [tag](./tags.md), or by [search](./search.md) query, and results are paginated — see [Pagination](./pagination.md) for how "Load More" works on large libraries.
