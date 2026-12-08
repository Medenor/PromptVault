---
title: Prompt Versioning
sidebar_position: 1
---

# Prompt Versioning

PromptVault keeps a history of each prompt so you can see how it changed and restore an earlier version.

## Automatic Versioning {#automatic-versioning}

Every save takes a snapshot of the prompt and assigns the next history number, starting at #1. Each version records the date, author, and change note.

Enter a note in **What did you change? (optional)** to explain your changes. A blank note gets a default: “Created” on the first save or “Edited” on later saves.

Open **Advanced** to set a semantic version label such as `1.0.0`. Existing labels appear here when you edit a prompt. Saving a lower label shows a warning.

In the reading pane’s **⋯** menu, **Copy with version label** copies the prompt with its semantic version label. Set a label in **Advanced** to use this action. If the prompt starts with frontmatter that has `name` and `description`, as a `SKILL.md` does, the label is written there as `metadata.version`. Otherwise it is added as a comment on the last line.

## Viewing Version History {#viewing-version-history}

Open the version history for any prompt via:

- The keyboard shortcut `Alt+Shift+H`
- The "Version History" button in the prompt editor

The history modal lists every version newest-first, with its change note and metadata, a search box to find a specific version, and quick actions to compare or revert.

## Comparing Versions {#comparing-versions}

From the version history modal, select any two versions to see a detailed diff across all prompt fields (title, content, category, tags, notes).

Text fields use character-level diff highlighting rather than line-level diffs, so small edits — a typo fix, a punctuation change, a single added word — are easy to spot instead of being buried in a wall of "changed line" noise. Insertions appear with a green highlight, deletions with a red strikethrough, and unchanged text stays neutral.

## Reverting to a Previous Version {#reverting-to-a-previous-version}

From the comparison or history view, you can revert a prompt to any prior version. Reverting creates a **new** version containing the old content — it doesn't delete history, so the revert itself is also tracked and can be undone by reverting again.

## Why This Matters {#why-this-matters}

If you're iterating on a prompt and a new variant performs worse, you can always get back to what worked without having to remember or manually re-type the previous wording.
