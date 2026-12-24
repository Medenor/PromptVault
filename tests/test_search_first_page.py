# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Full-text search pages are built in the database (#356).

The expected pages come from a reference implementation of the previous
algorithm: rank and highlight every match, then filter, sort and slice in
Python. Every test runs on SQLite, and on PostgreSQL when DATABASE_URL is set.
"""

import unicodedata
import uuid
from datetime import datetime

import pytest
from sqlalchemy import event, text
from sqlalchemy.orm import Session

from src.db.models import Category, Prompt, PromptShare, Tag, User
from src.db.repositories.prompt_repository import (
    SIGNED_OUT_VIEWER,
    PromptRepository,
)
from src.db.search.fts import (
    MATCH_START,
    case_sensitive_word_pattern,
    sanitize_fts_query,
    ts_headline_options,
)

_QUERY = "needle"
_SECRET = "classified"
_SAME_TIME = datetime(2026, 1, 1, 12, 0)


def _user(session: Session, name: str) -> User:
    user = User(
        id=str(uuid.uuid4()),
        username=f"{name}_{uuid.uuid4().hex[:8]}",
        display_name=name,
        email=f"{uuid.uuid4().hex[:12]}@example.com",
        password_hash="x",
        role="user",
    )
    session.add(user)
    session.flush()
    return user


@pytest.fixture
def library(fts_dialect_matrix: Session):
    """A small library with every visibility case, ties and filters."""
    session = fts_dialect_matrix
    viewer = _user(session, "viewer")
    other = _user(session, "other")
    work = Category(name="Work", description="")
    home = Category(name="Home", description="")
    red = Tag(name="red")
    blue = Tag(name="blue")
    session.add_all([work, home, red, blue])
    session.flush()
    ids: dict[str, int] = {}

    def add(key, *, owner=viewer, share=False, day=None, **fields):
        stamp = datetime(2026, 2, day) if day else _SAME_TIME
        values = {
            "title": f"Doc {key}",
            "prompt": f"body with a {_QUERY} inside",
            "category_id": work.id,
            "created_at": stamp,
            "updated_at": stamp,
        } | fields
        prompt = Prompt(user_id=owner.id, **values)
        session.add(prompt)
        session.flush()
        ids[key] = prompt.id
        if share:
            session.add(
                PromptShare(
                    prompt_id=prompt.id, grantee_user_id=viewer.id, permission="read"
                )
            )
        return prompt

    # Identical text and timestamps: equal rank and equal sort keys.
    for n in range(7):
        add(f"tie{n}", title="Same title")
    add("titlehit", title="Needle handbook", prompt="nothing else", day=3)
    add("notehit", prompt="plain body", note="a needle note", day=4)
    add("upper", prompt="NEEDLE Needle in capitals", day=5)
    add("cased", prompt="a Needle only", day=6)
    add("tagged", tags=[red, blue], favorite=True, day=7)
    add("tagged_home", tags=[blue], category_id=home.id, day=8)
    add("skill", item_type="skill", tags=[red], day=9)
    add("shared", owner=other, share=True, tags=[red], day=10)
    add("shared_skill", owner=other, share=True, item_type="skill", day=11)
    add("shared_favorite", owner=other, share=True, favorite=True, day=12)
    add("legacy", owner=other, legacy_public=True, day=13)
    add("trashed", trashed_at=_SAME_TIME, tags=[red])
    add("trashed_shared", owner=other, share=True, trashed_at=_SAME_TIME)
    secret = f"{_SECRET} needle Needle text"
    add("private", owner=other, title="Needle secret", prompt=secret, tags=[red])
    add("private_skill", owner=other, prompt=secret, item_type="skill")
    add("revoked", owner=other, share=True, prompt=secret, favorite=True)
    session.query(PromptShare).filter_by(prompt_id=ids["revoked"]).delete()
    session.commit()
    return session, viewer.id, ids


def _all_matches(session: Session, query: str) -> dict[int, tuple[float, str | None]]:
    """Rank and snippet of every match, as the previous implementation did."""
    safe = sanitize_fts_query(query)
    assert safe is not None
    if session.get_bind().dialect.name == "sqlite":
        rows = session.execute(
            text(
                "SELECT rowid AS id, bm25(prompts_fts, 10.0, 4.0, 1.0) AS rank, "
                "snippet(prompts_fts, 1, '[[MATCH]]', '[[/MATCH]]', '...', 32) "
                "AS snippet FROM prompts_fts WHERE prompts_fts MATCH :q"
            ),
            {"q": safe.to_fts5_match()},
        )
        sign = 1
    else:
        rows = session.execute(
            text(
                "SELECT id, ts_rank(search_vector, to_tsquery('simple', :q)) AS rank, "
                "ts_headline('simple', prompt, to_tsquery('simple', :q), :opts) "
                "AS snippet FROM prompts "
                "WHERE search_vector @@ to_tsquery('simple', :q)"
            ),
            {"q": safe.to_tsquery(), "opts": ts_headline_options()},
        )
        sign = -1
    return {
        row.id: (
            sign * row.rank,
            row.snippet if MATCH_START in (row.snippet or "") else None,
        )
        for row in rows
    }


def _reference(
    session: Session,
    query: str,
    *,
    visible_to_user_id=None,
    shared_only=False,
    category=None,
    tags=None,
    favorite=None,
    item_type=None,
    case_sensitive=False,
    ranked=True,
    sort=None,
) -> list[tuple[int, str | None]]:
    """Every result in order, with its snippet."""
    matches = _all_matches(session, query)
    viewer = visible_to_user_id

    def visible(p: Prompt) -> bool:
        granted = any(share.grantee_user_id == viewer for share in p.shares)
        if viewer is None:
            return True
        if viewer == SIGNED_OUT_VIEWER:
            return False
        if shared_only:
            return granted
        return p.user_id == viewer or p.legacy_public or granted

    def keep(p: Prompt) -> bool:
        if p.id not in matches or p.trashed_at is not None:
            return False
        if item_type and p.item_type != item_type:
            return False
        if category and p.category.name != category:
            return False
        if tags and not {tag.name for tag in p.tags} & set(tags):
            return False
        if favorite is not None:
            if p.favorite != favorite:
                return False
            if viewer is not None and p.user_id != viewer:
                return False
        elif not visible(p):
            return False
        if case_sensitive:
            pattern = case_sensitive_word_pattern(query)
            return bool(pattern) and any(
                pattern.search(unicodedata.normalize("NFC", value or ""))
                for value in (p.title, p.prompt, p.note)
            )
        return True

    rows = [p for p in session.query(Prompt).all() if keep(p)]
    if sort is None and ranked:
        rows.sort(key=lambda p: (matches[p.id][0], p.id))
    elif sort == "title":
        rows.sort(key=lambda p: (p.title.lower(), p.id))
    elif sort == "created":
        rows.sort(key=lambda p: (p.created_at, p.id), reverse=True)
    else:
        rows.sort(key=lambda p: (p.updated_at, p.created_at, p.id), reverse=True)
    snippets = ranked and sort is None and not case_sensitive
    return [(p.id, matches[p.id][1] if snippets else None) for p in rows]


_FILTERS = [
    {},
    {"category": "Work"},
    {"category": "Home"},
    {"tags": ["red"]},
    {"tags": ["red", "blue"]},
    {"favorite": True},
    {"item_type": "skill"},
    {"item_type": "prompt", "tags": ["red"]},
    {"shared_only": True},
    {"shared_only": True, "item_type": "skill"},
]
_ORDERS = [
    {},
    {"ranked": False},
    {"sort": "updated"},
    {"sort": "created"},
    {"sort": "title"},
]


@pytest.mark.parametrize("case_sensitive", [False, True], ids=["anycase", "cased"])
@pytest.mark.parametrize("who", ["viewer", "unscoped", "signed_out"])
def test_pages_match_the_reference(library, who, case_sensitive):
    session, viewer, ids = library
    repo = PromptRepository(session)
    scope = {"viewer": viewer, "unscoped": None, "signed_out": SIGNED_OUT_VIEWER}[who]
    query = "Needle" if case_sensitive else _QUERY

    for filters in _FILTERS:
        for order in _ORDERS:
            criteria = {
                "visible_to_user_id": scope,
                "case_sensitive": case_sensitive,
                **filters,
                **order,
            }
            expected = _reference(session, query, **criteria)
            label = f"{who} {criteria}"
            # Pages of three, including one past the end.
            for offset in range(0, len(expected) + 4, 3):
                page = repo.search_page(query, limit=3, offset=offset, **criteria)
                got = [(p.id, context) for p, context in page.items]
                assert got == expected[offset : offset + 3], f"{label} @{offset}"
                assert page.total == len(expected), f"{label} @{offset}"

        unsorted = {k: v for k, v in criteria.items() if k != "sort"}
        assert repo.count(query, **unsorted) == len(expected), label
        rows = repo.search(query, **unsorted)
        assert sorted(p.id for p, _ in rows) == sorted(i for i, _ in expected)


def test_invisible_prompts_never_reach_results_totals_or_snippets(library):
    session, viewer, ids = library
    hidden = {
        ids[key]
        for key in (
            "private",
            "private_skill",
            "revoked",
            "trashed",
            "trashed_shared",
        )
    }
    page = PromptRepository(session).search_page(_QUERY, visible_to_user_id=viewer)

    assert page.total == len(ids) - len(hidden)
    assert not hidden & {p.id for p, _ in page.items}
    assert not any(_SECRET in (context or "") for _, context in page.items)
    assert any(context for _, context in page.items)
    only_hidden = PromptRepository(session).search_page(
        _SECRET, visible_to_user_id=viewer
    )
    assert only_hidden == ([], 0)


def test_equal_ranks_and_timestamps_page_without_gaps_or_repeats(library):
    session, viewer, ids = library
    repo = PromptRepository(session)
    ties = [ids[f"tie{n}"] for n in range(7)]
    for order in ({}, {"sort": "updated"}, {"sort": "created"}, {"sort": "title"}):
        seen = []
        for offset in range(len(ids)):
            page = repo.search_page(
                _QUERY, limit=1, offset=offset, visible_to_user_id=viewer, **order
            )
            seen += [p.id for p, _ in page.items]
        assert len(seen) == len(set(seen)) == page.total
        expected = ties if order in ({}, {"sort": "title"}) else ties[::-1]
        assert [i for i in seen if i in ties] == expected, order

    # The library listing uses the same default order.
    listed = [p.id for p, _ in repo.search_page(visible_to_user_id=viewer).items]
    assert [i for i in listed if i in ties] == ties[::-1]


@pytest.mark.parametrize("partial", [False, True], ids=["fulltext", "substring"])
def test_tags_combine_with_every_order(library, partial):
    """PostgreSQL rejects DISTINCT with an ORDER BY term it does not select."""
    session, viewer, ids = library
    expected = {ids[k] for k in ("tagged", "tagged_home", "skill", "shared")}
    for sort in (None, "updated", "created", "title"):
        page = PromptRepository(session).search_page(
            _QUERY,
            tags=["red", "blue"],
            visible_to_user_id=viewer,
            partial=partial,
            sort=sort,
        )
        assert {p.id for p, _ in page.items} == expected
        assert page.total == len(page.items) == len(expected)


@pytest.mark.parametrize("query", [None, _QUERY])
def test_offset_beyond_the_database_range_is_past_the_end(library, query):
    session, viewer, _ = library
    repo = PromptRepository(session)
    for case_sensitive in (False, True):
        criteria = {"visible_to_user_id": viewer, "case_sensitive": case_sensitive}
        page = repo.search_page(query, limit=5, offset=10**30, **criteria)
        assert page.items == []
        assert page.total == repo.count(query, **criteria)


def test_rejected_query_falls_back_and_leaves_the_session_usable(library):
    """PostgreSQL rejects a lone apostrophe; SQLite accepts it."""
    session, viewer, ids = library
    repo = PromptRepository(session)
    page = repo.search_page("'", limit=2, visible_to_user_id=viewer)
    assert page.total == repo.count("'", visible_to_user_id=viewer)
    assert repo.search_page(_QUERY, visible_to_user_id=viewer).total > 0


@pytest.mark.parametrize("case_sensitive", [False, True], ids=["anycase", "cased"])
@pytest.mark.parametrize(
    "criteria",
    [
        {},
        {"sort": "title"},
        {"tags": ["red"]},
        {"category": "Work"},
        {"shared_only": True},
    ],
    ids=["ranked", "title", "tags", "category", "shared"],
)
def test_sqlite_looks_up_only_the_hits_for_a_scoped_search(
    library, criteria, case_sensitive
):
    """Walking prompts instead makes a rare term cost the whole library."""
    session, viewer, _ = library
    if session.get_bind().dialect.name != "sqlite":
        pytest.skip("SQLite query plan")
    repo = PromptRepository(session)
    scope = {
        "visible_to_user_id": viewer,
        "case_sensitive": case_sensitive,
        **criteria,
    }
    statements = []

    def record(_conn, _cursor, statement, parameters, *_args):
        statements.append((statement, parameters))

    event.listen(session.get_bind(), "before_cursor_execute", record)
    repo.search_page("Needle", limit=2, **scope)
    repo.count("Needle", **{k: v for k, v in scope.items() if k != "sort"})
    event.remove(session.get_bind(), "before_cursor_execute", record)

    connection = session.connection().connection.driver_connection
    joined = [item for item in statements if "fts_hits" in item[0]]
    assert len(joined) == 2
    for statement, parameters in joined:
        plan = [
            row[3]
            for row in connection.execute(f"EXPLAIN QUERY PLAN {statement}", parameters)
        ]
        on_prompts = [
            step
            for step in plan
            if step.split()[:2] in (["SCAN", "prompts"], ["SEARCH", "prompts"])
        ]
        assert on_prompts == [
            "SEARCH prompts USING INTEGER PRIMARY KEY (rowid=?)"
        ], plan


class _Work:
    """ORM prompts loaded and statements run while the block is open."""

    def __init__(self, session: Session):
        self.session = session
        self.loaded = 0
        self.statements: list[tuple[str, int]] = []

    def __enter__(self):
        self.session.expunge_all()
        event.listen(Prompt, "load", self._load)
        event.listen(self.session.get_bind(), "before_cursor_execute", self._run)
        return self

    def __exit__(self, *_exc):
        event.remove(Prompt, "load", self._load)
        event.remove(self.session.get_bind(), "before_cursor_execute", self._run)

    def _load(self, *_args):
        self.loaded += 1

    def _run(self, _conn, _cursor, statement, parameters, *_args):
        self.statements.append((statement, len(parameters)))

    def snippet_statements(self):
        return [
            item
            for item in self.statements
            if "snippet(" in item[0] or "ts_headline(" in item[0]
        ]


@pytest.mark.parametrize("case_sensitive", [False, True], ids=["anycase", "cased"])
@pytest.mark.parametrize("sort", [None, "title"])
def test_only_the_page_is_materialized(library, case_sensitive, sort):
    session, viewer, _ = library
    repo = PromptRepository(session)
    query = "Needle" if case_sensitive else _QUERY

    with _Work(session) as work:
        page = repo.search_page(
            query,
            limit=2,
            offset=1,
            visible_to_user_id=viewer,
            case_sensitive=case_sensitive,
            sort=sort,
        )
    assert page.total >= 3  # more matches than the page
    assert work.loaded == len(page.items) == 2
    snippets = work.snippet_statements()
    assert len(snippets) == (0 if case_sensitive or sort else 1)
    # The page's two ids plus the query and highlight options.
    assert all(parameters <= 9 for _, parameters in snippets)

    with _Work(session) as work:
        total = repo.count(
            query, visible_to_user_id=viewer, case_sensitive=case_sensitive
        )
    assert total == page.total
    assert work.loaded == 0
    assert work.snippet_statements() == []
