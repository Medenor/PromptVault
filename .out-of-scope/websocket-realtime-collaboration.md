# Real-time collaboration over WebSockets

PromptVault does not push live updates over WebSockets, and it does not offer presence indicators, typing indicators, or edit locks.

## Why this is out of scope

Live collaboration needs a persistent connection layer, a message protocol, presence tracking, reconnection logic, and a conflict-resolution UI. Together that is a second application running next to the request-response API, and it is the part of the codebase most likely to break in subtle ways. The project's stated scope is a private library for individuals and small teams, where two people editing the same prompt at the same moment is rare.

The real risk, overwriting someone else's change, is handled more cheaply. Each prompt already has versions, so a save can be rejected when the version has changed since it was loaded (HTTP 409), and the page can refresh the list periodically or on focus. Those two measures cover the practical cases without a live channel.

## What remains in scope

- Reject a save when the prompt's version has changed since it was loaded.
- Refresh the list periodically or on focus, so changes by others appear.

## Prior requests

- #18: "Collaborative Editing & Real-time Updates". Rejected for the WebSocket design, presence, typing indicators, edit locks and live-conflict UI. The version-conflict check and periodic refresh remain open in #18.
