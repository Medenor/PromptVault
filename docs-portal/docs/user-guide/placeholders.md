---
title: Placeholders
sidebar_position: 4
---

# Placeholders

Placeholders turn a static prompt into a reusable template: write a bracketed token like `[DURATION]` or a braced token like `{DURATION}` anywhere in a prompt's content, and the reading pane gives you a field to fill it in before you copy the prompt.

## Recognized Syntax {#recognized-syntax}

A placeholder name must be 2 or more characters made up of uppercase letters, digits, underscores, or spaces — for example `[DURATION]`, `[TYPE OF PRESENTATION]`, or `{MAX_RETRIES}`. Lowercase, mixed-case, and hyphenated tokens (like `[Duration]` or `[YYYY-MM-DD]`) are **not** recognized as placeholders and are left as plain text, as are stray brackets that don't form a well-matched pair.

`[DURATION]` and `{DURATION}` are treated as two distinct placeholders, even though they share a name — the bracket and brace syntaxes don't merge.

## Filling In Values on Copy {#filling-in-values-on-copy}

When a prompt contains placeholders, the reading pane shows a **Fill in placeholders** panel above the text, with one input field per distinct placeholder. If the same placeholder appears multiple times in the prompt, it still gets a single field — the value you enter replaces every occurrence. The text below updates as you type: placeholders still to fill are highlighted in amber and filled values in blue. **Copy** copies exactly the text you see. A blank field's placeholder token is copied unchanged in its original form.

Prompts with no placeholders have no panel and copy at once. Values are never saved, and they are cleared when you select another prompt.

## Placeholders Elsewhere in PromptVault {#placeholders-elsewhere-in-promptvault}

Outside of the reading pane, a placeholder token is treated as ordinary text everywhere: [version history](./versioning.md) stores each version's raw content with tokens intact, [search](./search.md) and category/tag filtering match placeholder text like any other text, and [exported](./import-export.md) content contains the original, unsubstituted tokens. The version-history and diff views are read-only and never offer placeholder fields — to copy an older version with values filled in, revert to it first, then use the regular Copy action.
