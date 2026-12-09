# Third-party export integrations and social previews

PromptVault does not ship integrations with external services (Notion, Confluence, Slack, Zapier, Make.com), social-media preview cards, Anki or OPML export, or QR-code sharing. Export stays in PromptVault's own formats, and sharing happens through PromptVault's sharing features.

## Why this is out of scope

Each integration is a separate API client that must follow another company's changing API, auth scheme and rate limits. A self-hosted project of this size cannot keep a set of them working reliably, and a broken integration looks like a bug in PromptVault. A Notion or Confluence connector also needs stored third-party credentials, which widens the security surface for a feature only some users would use.

Automation belongs one layer up. The stable, documented export formats (JSON, CSV, Markdown and HTML) and an API for them let users connect PromptVault to Zapier, Make or a script themselves, without the project owning those connectors.

Social preview cards and Anki or OPML exports serve audiences outside the project's core use: sharing prompts with friends and studying them. Each one is a small feature with its own maintenance cost and little benefit for the core user.

## What remains in scope

- A print-friendly HTML export, which also gives PDF through the browser.
- Batch export of the prompts selected in the library (see #158).

## Prior requests

- #24: "Export & Sharing Enhancements". Rejected for the third-party integrations, social previews, Anki, OPML, QR codes and Zapier items. The print-friendly export and batch export remain open in #24.
