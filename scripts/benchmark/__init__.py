# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Repeatable performance benchmark for PromptVault (see docs/PERFORMANCE.md)."""

SCHEMA_VERSION = 1

# Alembic head of PromptVault 1.22.0. The dataset is inserted at this revision
# and the measured checkout is then upgraded to its own head, so later
# migrations backfill the rows the way they would for a real installation.
SEED_REVISION = "a839e7bb46ac"
