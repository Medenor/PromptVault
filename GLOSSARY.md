<!-- SPDX-License-Identifier: MPL-2.0 -->

# PromptVault

A shared library where people keep, version, organise and share AI prompts and skills.

## Language

### Library

**Item**:
A Prompt or a Skill, the unit that is listed, searched, organised and moved to Trash.
_Avoid_: Vault item, library item, content item; "prompt" when Skills are included

**Prompt**:
An Item made of one text, with a version history and optional share grants.

**Skill**:
An Item made of a set of files with a `SKILL.md` entry point. It has no version history and cannot be shared.
_Avoid_: Skill package

**Category**:
The single classification an Item may have.

**Tag**:
A label attached to Items; an Item may have several.

**Unused**:
Said of a Category or Tag that no Item outside Trash carries.
_Avoid_: Orphan

**Uncategorized**, **Untagged**:
Said of an Item that has no Category, or no Tag.
_Avoid_: Orphan

### Versions

**Version**:
An immutable snapshot of a Prompt, recorded each time it is created, updated or reverted.
_Avoid_: Revision

**Version number**:
The sequential number the application gives each Version of a Prompt.

**Semantic version**:
An optional `MAJOR.MINOR.PATCH` label that a user gives a Prompt. Each Version records the label in force at the time, and several Versions may carry the same one.
_Avoid_: Version number

**Revert**:
To bring a Prompt back to the state of an earlier Version by adding a new Version.
_Avoid_: Restore, rollback

### Users and access

**Viewer**:
The role that works on its own Items and on Prompts shared with it, and can read but not manage Categories and Tags. Despite the name, it is not read-only.

**Editor**:
The role that has a Viewer's rights and also manages Categories and Tags.

**Admin**:
The role that can access every Item and manage users and system-wide operations.
_Avoid_: Administrator

**Owner**:
The user an Item belongs to. An Item whose owner's account was permanently deleted is **ownerless**.
_Avoid_: Author (the author is whoever made a given Version); orphan

**Share grant**:
Access to one Prompt, at **read** or **edit** level, given by its Owner or an Admin to another user. Edit covers changing and reverting the Prompt, but not deleting or sharing it.
_Avoid_: Share, permission

**Grantee**:
The user a Share grant is given to.
_Avoid_: Recipient

**Permission level**:
What a user can do with one Prompt: **owner**, **edit**, **read** or none. The owner level is held by the Owner and by every Admin, so holding it does not make a user the Owner.

**Legacy-public**:
Said of a Prompt created before Prompts became private by default, which every signed-in user can read until its Owner or an Admin makes it private. The change cannot be reversed.
_Avoid_: Grandfathered, grandfathered-public, public

**Anonymous mode**:
A deployment with authentication disabled: nobody signs in and every caller has the rights of an Admin.
_Avoid_: Local mode, auth-disabled mode

**Unauthenticated request**:
A request without credentials to a deployment that has authentication enabled.
_Avoid_: Anonymous caller, anonymous request

**System user**:
The shared account that stands in as the acting user in Anonymous mode.
_Avoid_: Default user, anonymous user

**Deactivation**:
Disabling a user account while keeping the account, its Items and its Share grants.
_Avoid_: Soft delete

### Deletion and undo

**Trash**:
The holding area for deleted Items, from which they can be brought back with everything they had. Deleting an Item means moving it there.
_Avoid_: Soft delete, recycle bin

**Trash operation**:
One deletion, of a single Item or a bulk selection, that can be undone as a whole.
_Avoid_: Undo operation, delete batch

**Trash restore**:
Bringing an Item back from Trash.
_Avoid_: Restore (unqualified), undelete

**Permanent deletion**:
The irreversible removal of an Item from Trash at the request of its Owner or an Admin.
_Avoid_: Purge, hard delete

**Purge**:
The automatic, irreversible removal of an Item that has spent 30 days in Trash.
_Avoid_: Cleanup

**Undo operation**:
A recorded change to Categories or Tags that the user who made it can reverse. Deleting an Item is not one; that is a Trash operation.

### Backups

**Backup**:
A snapshot of the application's data kept so that it can be restored. Items in Trash are left out.
_Avoid_: Export (an export carries Prompts for use elsewhere)

**Backup kind**:
Whether a Backup is full or incremental.
_Avoid_: Backup type (the format of the database copy)

**Full backup**:
A Backup that can be restored on its own.

**Incremental backup**:
A Backup that holds only the changes since an earlier one. The term is reserved: the application does not create these.

**Backup restore**:
Overwriting current data with data from a Backup, either all of it or a selection.
_Avoid_: Restore (unqualified), revert
