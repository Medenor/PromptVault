# Transfer ownership when an admin deletes a user

PromptVault does not reassign a deleted user's prompts and skills to another user. Deleting a user leaves their ownerless prompts in place, and admins can still find and revoke them.

## Why this is out of scope

The original spec (REQ-AUTH-011) asked for ownership to be transferred on user deletion. It was downgraded to MAY because spec 007 (FR-014) already lets ownerless prompts persist and stay revocable by admins, so the data stays reachable without a transfer.

Building the transfer would add an optional `transfer_to` field to `DELETE /api/admin/users/{id}`, validation of the target user, a move of prompts and skills inside the same transaction, and a dedicated audit entry. That is a cross-cutting change for a case the current ownership model already handles, and it adds a second path that can reassign content silently.

## Prior requests

- #237: "feat: transfer ownership when an admin deletes a user (optional)"
