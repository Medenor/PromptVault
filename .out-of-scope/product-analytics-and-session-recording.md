# Product analytics and session recording

PromptVault does not add third-party product analytics, user session recording, funnel or retention tracking, A/B testing, or satisfaction surveys.

## Why this is out of scope

PromptVault is a self-hosted tool for private prompt libraries and small teams. Its users run the instance themselves, and the product is meant to be used without any telemetry leaving the server. Several of these features need the browser to send behaviour data to an outside service, or to record what a person does on screen. Both cut against that promise, and they would need consent flows and retention policies that a self-hosted project should not carry.

The features also serve a product team that tunes a service for many users. PromptVault has no such team. The useful question for its owner is "is my instance healthy?", not "how do users move through the funnel?".

The owner-facing usage question is covered in a different way: an owner-scoped dashboard built on the existing audit log (see #56). Operational health is covered by a narrower request-timing and error-count slice, tracked separately.

## Prior requests

- #23: "Performance Monitoring & Analytics". Rejected for the product-analytics, session-recording, funnel, retention, A/B testing, NPS and on-call parts. The operational metrics slice is tracked in a new, narrower issue.
