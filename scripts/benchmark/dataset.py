# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Deterministic synthetic library: pure data, no database or application import.

The same profile and seed always produce the same rows, checked by
:func:`digest`.
"""

import hashlib
import json
import random
import uuid
from collections.abc import Iterator
from dataclasses import asdict, dataclass
from datetime import datetime, timedelta

from . import textgen

DEFAULT_SEED = 355
# Synthetic credentials of the disposable instance.
PASSWORD = "Bench-Test-Password123!"
ADMIN = "bench_admin"
USER = "bench_user"

_EPOCH = datetime(2025, 1, 1)


@dataclass(frozen=True)
class Profile:
    """Size of one dataset profile."""

    name: str
    users: int
    categories: int
    tags: int
    prompts: int
    long_prompts: int
    long_versions: int
    long_version_bytes: int
    small_skills: int
    large_skill_files: int
    long_skill_md_bytes: int


PROFILES = {
    "small": Profile("small", 4, 6, 12, 120, 1, 30, 3_000, 2, 30, 20_000),
    "baseline": Profile("baseline", 8, 20, 60, 5_000, 3, 400, 6_000, 20, 400, 400_000),
}


def _uuid(rng: random.Random) -> str:
    return str(uuid.UUID(int=rng.getrandbits(128), version=4))


def _time(minutes: int) -> datetime:
    return _EPOCH + timedelta(minutes=minutes)


class Dataset:
    """Rows of one synthetic library, grouped by table."""

    def __init__(self, profile: Profile, seed: int = DEFAULT_SEED):
        self.profile = profile
        self.seed = seed
        self.rng = random.Random(f"{profile.name}:{seed}")
        self.tables: dict[str, list[dict]] = {
            name: []
            for name in (
                "users",
                "categories",
                "tags",
                "prompts",
                "prompt_tags",
                "prompt_versions",
                "prompt_branches",
                "prompt_shares",
                "skill_packages",
                "skill_files",
            )
        }
        self.access: dict[str, int] = {}
        self._tags: dict[int, list[str]] = {}
        self.special: dict[str, object] = {}
        self._build()

    # ------------------------------------------------------------------ build

    def _build(self) -> None:
        self._build_users()
        self._build_taxonomy()
        for number in range(1, self.profile.prompts + 1):
            self._build_prompt(number)
        next_id = self.profile.prompts + 1
        next_id = self._build_long_prompts(next_id)
        self._build_skills(next_id)

    def _build_users(self) -> None:
        names = [ADMIN, USER] + [
            f"bench_member_{n}" for n in range(1, self.profile.users - 1)
        ]
        for index, name in enumerate(names):
            self.tables["users"].append(
                {
                    "id": _uuid(self.rng),
                    "username": name,
                    "email": f"{name}@example.invalid",
                    "role": "admin" if name == ADMIN else "editor",
                    "created_at": _time(index),
                }
            )
        self.user_ids = {u["username"]: u["id"] for u in self.tables["users"]}
        self.others = [u["id"] for u in self.tables["users"][2:]]

    def _build_taxonomy(self) -> None:
        for table, count, prefix in (
            ("categories", self.profile.categories, "Category"),
            ("tags", self.profile.tags, "tag"),
        ):
            for number in range(1, count + 1):
                self.tables[table].append(
                    {
                        "id": number,
                        "name": f"{prefix}-{number:02d}",
                        "created_at": _time(number),
                    }
                )

    def _add_prompt(
        self,
        prompt_id: int,
        *,
        title: str,
        text: str,
        owner: str,
        updated: datetime,
        note: str = "",
        favorite: bool = False,
        legacy_public: bool = False,
        item_type: str = "prompt",
        trashed_days_ago: int | None = None,
    ) -> dict:
        row = {
            "id": prompt_id,
            "title": title,
            "prompt": text,
            "note": note,
            "category_id": self.rng.randint(1, self.profile.categories),
            "favorite": favorite,
            "legacy_public": legacy_public,
            "item_type": item_type,
            "user_id": owner,
            "created_at": updated - timedelta(days=self.rng.randint(0, 60)),
            "updated_at": updated,
            # Relative to the seeding day, so the Trash purge never removes it.
            "trashed_days_ago": trashed_days_ago,
        }
        self.tables["prompts"].append(row)
        chosen = sorted(
            self.rng.sample(range(1, self.profile.tags + 1), self.rng.randint(0, 4))
        )
        self._tags[prompt_id] = [f"tag-{tag_id:02d}" for tag_id in chosen]
        for tag_id in chosen:
            self.tables["prompt_tags"].append(
                {"prompt_id": prompt_id, "tag_id": tag_id}
            )
        return row

    def _add_versions(self, row: dict, bodies: list[str], authors: list[str]) -> None:
        parent = None
        for number, text in enumerate(bodies, 1):
            version_id = _uuid(self.rng)
            self.tables["prompt_versions"].append(
                {
                    "prompt_id": row["id"],
                    "version_id": version_id,
                    "version_number": number,
                    "title": row["title"],
                    "prompt": text,
                    "category_id": row["category_id"],
                    "note": row["note"],
                    "tags": self._tags[row["id"]],
                    "favorite": row["favorite"],
                    "author": authors[(number - 1) % len(authors)],
                    "message": "Initial commit" if number == 1 else f"Edit {number}",
                    "created_at": row["created_at"] + timedelta(minutes=number),
                    "parent_version_id": parent,
                }
            )
            parent = version_id
        self.tables["prompt_branches"].append(
            {
                "prompt_id": row["id"],
                "branch_name": "main",
                "current_version_id": parent,
            }
        )

    def _share(self, prompt_id: int, grantee: str, permission: str, by: str) -> None:
        self.tables["prompt_shares"].append(
            {
                "prompt_id": prompt_id,
                "grantee_user_id": grantee,
                "permission": permission,
                "granted_by": by,
            }
        )

    def _build_prompt(self, number: int) -> None:
        rng = self.rng
        user, admin = self.user_ids[USER], self.user_ids[ADMIN]
        draw = rng.random()
        if draw < 0.20:
            kind, owner = "owned_by_user", user
        elif draw < 0.30:
            kind, owner = "owned_by_admin", admin
        else:
            owner = rng.choice(self.others)
            sub = rng.random()
            kind = (
                "shared_read"
                if sub < 0.12
                else (
                    "shared_edit"
                    if sub < 0.18
                    else (
                        "legacy_public"
                        if sub < 0.26
                        else "revoked" if sub < 0.31 else "private"
                    )
                )
            )
        trashed = rng.randint(1, 20) if rng.random() < 0.04 else None
        label = "trashed" if trashed else kind
        self.access[label] = self.access.get(label, 0) + 1
        text = textgen.body(rng)
        # Spread the rare term through the library, at least three times.
        if number % max(1, self.profile.prompts // 6) == 7:
            text += f"\n\nReference {textgen.RARE_TERM}."
        row = self._add_prompt(
            number,
            title=textgen.title(rng),
            text=text,
            owner=owner,
            updated=_time(1000 + rng.randrange(500_000)),
            note=textgen.sentence(rng) if rng.random() < 0.3 else "",
            favorite=rng.random() < 0.1,
            legacy_public=kind == "legacy_public",
            trashed_days_ago=trashed,
        )
        if kind in ("shared_read", "shared_edit"):
            self._share(number, user, kind.removeprefix("shared_"), owner)
        elif kind == "revoked":
            # The grant to USER was removed; another grantee still has one.
            self._share(number, rng.choice(self.others + [admin]), "read", owner)
        elif rng.random() < 0.05:
            self._share(number, rng.choice(self.others), "read", owner)
        count = rng.randint(2, 5) if rng.random() < 0.2 else 1
        bodies = [text]
        for _ in range(count - 1):
            bodies.insert(0, text[: rng.randint(len(text) // 2, len(text))])
        authors = [USER] if kind == "revoked" else [ADMIN, USER]
        self._add_versions(row, bodies, authors)

    def _build_long_prompts(self, next_id: int) -> int:
        rng = self.rng
        ids = []
        for index in range(self.profile.long_prompts):
            lines = textgen.paragraphs(rng, self.profile.long_version_bytes).split(
                "\n\n"
            )
            bodies = []
            for number in range(self.profile.long_versions):
                lines[rng.randrange(len(lines))] = (
                    f"Revision {number}. {textgen.sentence(rng)} "
                    f"{textgen.sentence(rng)}"
                )
                bodies.append("\n\n".join(lines))
            row = self._add_prompt(
                next_id,
                title=f"Long history {index + 1}",
                text=bodies[-1],
                owner=self.user_ids[USER],
                updated=_time(900_000 - index),
            )
            self._add_versions(row, bodies, [USER])
            ids.append(next_id)
            next_id += 1
        versions = [
            v for v in self.tables["prompt_versions"] if v["prompt_id"] == ids[0]
        ]
        self.special["long_prompt"] = {
            "id": ids[0],
            "title": "Long history 1",
            "versions": len(versions),
            "first_version": versions[0]["version_id"],
            "middle_version": versions[len(versions) // 2]["version_id"],
            # The parent of the middle version, for a neighbouring comparison.
            "before_middle_version": versions[len(versions) // 2 - 1]["version_id"],
            "last_version": versions[-1]["version_id"],
        }
        return next_id

    def _add_skill(
        self,
        prompt_id: int,
        name: str,
        skill_md: str,
        files: int,
        updated: datetime,
    ) -> list[str]:
        rng = self.rng
        identifier = name.lower().replace(" ", "-")
        row = self._add_prompt(
            prompt_id,
            title=name,
            text=skill_md,
            owner=self.user_ids[USER],
            updated=updated,
            item_type="skill",
        )
        contents = [("SKILL.md", skill_md)]
        for number in range(1, files):
            contents.append(
                (
                    f"references/group-{number % 10}/note-{number:04d}.md",
                    textgen.paragraphs(rng, rng.randint(500, 3500)),
                )
            )
        total = 0
        for path, text in contents:
            data = text.encode()
            total += len(data)
            self.tables["skill_files"].append(
                {
                    "prompt_id": prompt_id,
                    "path": path,
                    "path_folded": path.casefold(),
                    "size": len(data),
                    "sha256": hashlib.sha256(data).hexdigest(),
                    "is_text": True,
                    "content": data,
                }
            )
        self.tables["skill_packages"].append(
            {
                "prompt_id": prompt_id,
                "skill_identifier": identifier,
                "description": "Synthetic skill for benchmarking.",
                "total_bytes": total,
                "file_count": len(contents),
                "format_warnings": [],
                "source_archive_name": f"{identifier}.zip",
                "files_updated_at": updated,
            }
        )
        self._add_versions(row, [skill_md], [USER])
        return [path for path, _ in contents]

    def _skill_md(self, identifier: str, length: int) -> str:
        sections = []
        size = 0
        while size < length:
            section = (
                f"## Section {len(sections) + 1}\n\n"
                f"{textgen.paragraphs(self.rng, 900)}\n\n"
                "- first item\n- second item\n\n```sh\necho synthetic\n```\n"
            )
            sections.append(section)
            size += len(section)
        return (
            f"---\nname: {identifier}\ndescription: Synthetic skill.\n---\n"
            f"# {identifier}\n\n" + "\n".join(sections)
        )[:length]

    def _build_skills(self, next_id: int) -> None:
        for number in range(1, self.profile.small_skills + 1):
            self._add_skill(
                next_id,
                f"Small skill {number}",
                self._skill_md(f"small-skill-{number}", 2_000),
                self.rng.randint(3, 8),
                _time(10_000 + number * 997),
            )
            next_id += 1
        paths = self._add_skill(
            next_id,
            "Large skill",
            self._skill_md("large-skill", 8_000),
            self.profile.large_skill_files,
            _time(900_100),
        )
        self.special["large_skill"] = {
            "id": next_id,
            "title": "Large skill",
            "files": len(paths),
            "file_path": paths[len(paths) // 2],
        }
        next_id += 1
        self._add_skill(
            next_id,
            "Long instructions skill",
            self._skill_md("long-instructions-skill", self.profile.long_skill_md_bytes),
            3,
            _time(900_050),
        )
        self.special["long_skill"] = {"id": next_id}

    # ----------------------------------------------------------------- output

    def rows(self) -> Iterator[tuple[str, dict]]:
        """Every row as ``(table, row)`` in insertion order."""
        for table, rows in self.tables.items():
            for row in rows:
                yield table, row

    def digest(self) -> str:
        """SHA-256 over every generated row."""
        hasher = hashlib.sha256()
        for table, row in self.rows():
            payload = json.dumps(
                [table, row],
                sort_keys=True,
                default=lambda v: v.hex() if isinstance(v, bytes) else v.isoformat(),
            )
            hasher.update(payload.encode())
        return hasher.hexdigest()

    def summary(self) -> dict:
        """Counts and identifiers the scenarios and the report need."""
        return {
            "profile": asdict(self.profile),
            "seed": self.seed,
            "digest": self.digest(),
            "rows": {table: len(rows) for table, rows in self.tables.items()},
            "access": dict(sorted(self.access.items())),
            "special": self.special,
        }


def import_payload(rows: int, seed: int = DEFAULT_SEED) -> bytes:
    """A deterministic JSON import file of ``rows`` prompts."""
    rng = random.Random(f"import:{seed}")
    records = [
        {
            "title": f"Imported {number} {textgen.title(rng)}",
            "prompt": textgen.paragraphs(rng, rng.randint(1_000, 6_000)),
            "category": f"Category-{rng.randint(1, 6):02d}",
            "tags": [f"tag-{rng.randint(1, 12):02d}"],
            "note": "",
        }
        for number in range(rows)
    ]
    return json.dumps(records).encode()
