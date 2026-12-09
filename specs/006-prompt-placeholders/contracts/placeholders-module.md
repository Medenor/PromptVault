# Contract: `src/web/static/ts/utils/placeholders.ts` module interface

This feature has no network/API contract (no backend involved). The "contract" below is the public TypeScript interface (imported as `@/utils/placeholders`) that the copy call sites depend on, kept stable so unit tests and call sites can be written against it independently.

## `detectPlaceholders(content: string): PlaceholderToken[]`

- **Input**: raw prompt content string (may be empty, may contain zero, one, or many placeholder-like spans).
- **Output**: array of `PlaceholderToken` (see data-model.md), one per **distinct** `raw` value, in first-seen order. Empty array if none found.
- **Guarantees**:
  - Never throws — malformed/unmatched brackets (e.g. `"array[0]"`, `"[unterminated"`, `"[]"`) and non-conforming names (lowercase, too short, containing hyphens/slashes/punctuation) are simply not included in the result.
  - Only names matching `[A-Z0-9_ ]{2,}` (2+ uppercase ASCII letters, digits, underscores, or spaces) are recognized as placeholders.
  - Pure function: does not mutate `content`, no side effects.

## `substitutePlaceholders(content: string, values: Map<string, string>): string`

- **Input**: raw prompt content string, plus a map of `PlaceholderToken.raw` → user-provided value (only filled placeholders present as keys).
- **Output**: new string with every occurrence of each key in `values` replaced by its corresponding value; any placeholder-looking span not present as a key in `values` is left byte-for-byte unchanged.
- **Guarantees**:
  - Single pass — a substituted value is never re-scanned for further placeholder tokens (FR-013), even if it contains bracket/brace-like text.
  - Pure function: does not mutate `content` or `values`, no side effects, no network/DOM access.

## Call-site contract

The module exports `PlaceholderToken`, `detectPlaceholders` and `substitutePlaceholders`. Since spec 014 (library reading pane) the call sites are no longer `copyPrompt(id)` / `copyPromptWithVersion(id)` in a monolithic `app.ts`, and there is no placeholder modal:

1. `src/web/static/ts/app/pane-views.ts` calls `detectPlaceholders(prompt.prompt)` when it renders the selected prompt. A non-empty result adds an inline "Fill in placeholders" form (one input per token, labelled with `PlaceholderToken.label`, or the whole `raw` token when `[NAME]` and `{NAME}` share a label) above the prompt text. An empty result adds no form (FR-004).
2. The pane keeps the transient `values: Map<string, string>` (only filled fields are keys; clearing a field deletes its key). It is cleared when the selection changes and is never stored.
3. `src/web/static/ts/app/reading-pane.ts`: the Copy action calls `copyPromptText(substitutePlaceholders(prompt.prompt, values), id)`. Copy is immediate: there is no confirm or cancel step, and Copy with every field empty copies the raw content.
4. "Copy with version label" passes `new Map(values)` to `copyPromptWithVersion(id, values)` in `src/web/static/ts/app/prompt-crud.ts`, which fetches `POST /api/prompts/{id}/copy-with-version` and copies `substitutePlaceholders(data.content, values)`.
5. The version-history and diff views never call `detectPlaceholders` (FR-004a).
