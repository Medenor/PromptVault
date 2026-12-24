# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Prompt repository for PromptVault.

This module provides data access layer for Prompt model with advanced
search, filtering, and relationship management capabilities.
"""

import logging
import sqlite3
import unicodedata
from collections.abc import Callable
from datetime import UTC, datetime
from itertools import batched
from time import monotonic, sleep
from typing import NamedTuple

from sqlalchemy import Float, Integer, String, bindparam, false, func, or_, select, text
from sqlalchemy.exc import DBAPIError, OperationalError, ProgrammingError
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session, joinedload, selectinload
from sqlalchemy.sql.expression import Join

from src.db.models import (
    Category,
    Prompt,
    PromptBranch,
    PromptShare,
    PromptVersion,
    Tag,
    prompt_tags,
)
from src.db.repositories.base import BaseRepository
from src.db.search.fts import (
    MATCH_START,
    active_dialect,
    case_sensitive_word_pattern,
    fts5_snippet_args,
    sanitize_fts_query,
    ts_headline_options,
)

logger = logging.getLogger(__name__)

# bm25()/ts_rank column weights: title > prompt > note (data-model.md, FR-001).
_RANK_WEIGHT_TITLE = 10.0
_RANK_WEIGHT_PROMPT = 4.0
_RANK_WEIGHT_NOTE = 1.0

_REPLACEMENT_LOCK_TIMEOUT_SECONDS = 10.0
_REPLACEMENT_LOCK_RETRY_SECONDS = 0.05
_LOCK_NOT_AVAILABLE = "55P03"
# Set on a SQLite pool connection whose page cache may not spill; the engine
# turns spilling back on when the connection returns to the pool.
CACHE_SPILL_OFF = "promptvault_cache_spill_off"

# Rows read at a time by the case-sensitive scan, and ids per IN (...) list.
_SCAN_BATCH_SIZE = 500
_ID_BATCH_SIZE = 500
# Larger offsets overflow the drivers; they are past the end all the same.
_MAX_SQL_OFFSET = 2**63 - 1

# ``visible_to_user_id`` for a request with authentication on and no user: it
# sees nothing. ``None`` already means "unscoped" (admin, authentication off).
SIGNED_OUT_VIEWER = "__signed_out__"


_PG_SYNTAX_ERROR_SQLSTATE = "42601"
_SQLITE_FTS_SYNTAX_MARKERS = (
    "syntax error",
    "malformed match expression",
    "unterminated string",
    "no such column",  # an ``unknown:term`` column filter in an FTS5 query
)


def _fts_syntax_error_reason(exc: DBAPIError) -> str | None:
    """Return the engine's message when ``exc`` is a query-syntax rejection.

    ``None`` means the failure is something else (connection loss, missing
    index, permissions) and must be logged as an error with its traceback.
    """
    original = exc.orig
    if getattr(original, "sqlstate", None) == _PG_SYNTAX_ERROR_SQLSTATE:
        return str(original).splitlines()[0]
    if isinstance(original, sqlite3.OperationalError):
        message = str(original)
        if any(marker in message.lower() for marker in _SQLITE_FTS_SYNTAX_MARKERS):
            return message
    return None


class SearchPage(NamedTuple):
    """One page of search rows plus the total for the same criteria."""

    items: list[tuple[Prompt, str | None]]
    total: int


class _LeftDrivenJoin(Join):
    """A join that SQLite must evaluate from its left side (``CROSS JOIN``).

    SQLite cannot tell that a full-text hit set is small: it walks ``prompts``
    and probes the hits, so a rare term costs as much as the library is large.
    """

    inherit_cache = True

    def is_derived_from(self, fromclause) -> bool:
        # Join's version asks the textual hit set, which raises; a later
        # .join() (the category filter) calls this.
        return fromclause is self or self.right.is_derived_from(fromclause)


@compiles(_LeftDrivenJoin, "sqlite")
def _compile_left_driven_join(element, compiler, **kw):
    # The left side is a table name, so the first JOIN is this one.
    return compiler.visit_join(element, **kw).replace(" JOIN ", " CROSS JOIN ", 1)


def _list_relations() -> tuple:
    """Loader options for what a list item shows, one query per relationship."""
    return (
        selectinload(Prompt.category),
        selectinload(Prompt.tags),
        selectinload(Prompt.user),
        selectinload(Prompt.skill_package),
    )


class _FtsPage(NamedTuple):
    """The ids, snippets and total of one full-text page, before ORM loading."""

    ids: list[int]
    snippets: dict[int, str]
    total: int


class PromptRepository(BaseRepository[Prompt]):
    """Repository for Prompt model with search and filtering.

    Provides methods for CRUD operations plus advanced features like:
    - Whole-word full-text search and opt-in substring search
    - Category filtering
    - Tag filtering
    - Favorite filtering
    - Eager loading of relationships
    """

    def __init__(self, session: Session):
        """Initialize PromptRepository.

        Args:
            session: Database session
        """
        super().__init__(Prompt, session)

    def active_query(self):
        """Base query for normal item access."""
        return self.session.query(Prompt).filter(Prompt.trashed_at.is_(None))

    def get_by_id(
        self, id: int, *, visible_to_user_id: str | None = None
    ) -> Prompt | None:
        query = self.active_query().filter(Prompt.id == id)
        return self._apply_visibility_filter(query, visible_to_user_id, False).first()

    def get_all(self, skip: int = 0, limit: int | None = None) -> list[Prompt]:
        return self.active_query().offset(skip).limit(limit).all()

    def exists(self, id: int) -> bool:
        return self.get_by_id(id) is not None

    def lock_for_trash_write(self) -> None:
        """Serialize SQLite writes and take PostgreSQL's write lock before row locks."""
        dialect = active_dialect(self.session)
        if dialect == "sqlite":
            self.session.execute(text("BEGIN IMMEDIATE"))
        elif dialect == "postgresql":
            self.session.execute(text("LOCK TABLE prompts IN ROW EXCLUSIVE MODE"))

    def lock_trash_targets(
        self,
        ids: list[int],
        *,
        in_trash: bool,
        visible_to_user_id: str | None = None,
        owner_id: str | None = None,
    ) -> list[Prompt]:
        """Read and lock lifecycle targets in stable order for this transaction."""
        predicate = (
            Prompt.trashed_at.is_not(None) if in_trash else Prompt.trashed_at.is_(None)
        )
        query = self.session.query(Prompt).filter(predicate)
        query = self._apply_visibility_filter(query, visible_to_user_id, False)
        if owner_id is not None:
            query = query.filter(Prompt.user_id == owner_id)
        return [
            item
            for batch in batched(sorted(ids), 500, strict=False)
            for item in query.filter(Prompt.id.in_(batch))
            .order_by(Prompt.id)
            .populate_existing()
            .with_for_update()
            .all()
        ]

    def set_trash_state(
        self, items: list[Prompt], *, at: datetime | None, operation_id: str | None
    ) -> None:
        """Change lifecycle fields on already locked items."""
        if at is not None:
            at = at.replace(tzinfo=UTC) if at.tzinfo is None else at.astimezone(UTC)
        for batch in batched((item.id for item in items), 500, strict=False):
            self.session.query(Prompt).filter(Prompt.id.in_(batch)).update(
                {
                    Prompt.trashed_at: at,
                    Prompt.trash_operation_id: operation_id,
                    Prompt.updated_at: Prompt.updated_at,
                },
                synchronize_session="fetch",
            )

    def list_trash(
        self, *, owner_id: str | None, offset: int, limit: int
    ) -> tuple[list[tuple[Prompt, int]], int]:
        query = self.session.query(Prompt).filter(Prompt.trashed_at.is_not(None))
        if owner_id is not None:
            query = query.filter(Prompt.user_id == owner_id)
        version_count = (
            select(func.count(PromptVersion.id))
            .where(PromptVersion.prompt_id == Prompt.id)
            .scalar_subquery()
        )
        rows = (
            query.add_columns(version_count)
            .order_by(Prompt.trashed_at.desc(), Prompt.id.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
        return [(prompt, count) for prompt, count in rows], query.count()

    def purge_candidates(
        self, cutoff: datetime, limit: int, *, exclude: set[int]
    ) -> list[tuple[int, str]]:
        rows = (
            self.session.query(Prompt.id, Prompt.trash_operation_id)
            .filter(Prompt.trashed_at <= cutoff, Prompt.trash_operation_id.is_not(None))
            .filter(Prompt.id.not_in(exclude))
            .order_by(Prompt.trashed_at, Prompt.id)
            .limit(limit)
            .all()
        )
        return [(item_id, op_id) for item_id, op_id in rows if op_id is not None]

    def delete(self, id: int) -> bool:
        """Delete through the ORM, including lifecycle callers' locked Trash rows."""
        instance = super().get_by_id(id)
        if instance is None:
            return False
        self.session.delete(instance)
        self.session.flush()
        return True

    def lock_for_replacement(self) -> None:
        """Serialize replacement with metadata, prompt, and share writes.

        SQLite keeps the transaction's changes in memory until commit. A page
        cache that spills takes the exclusive lock early and holds it to the
        end, so every reader would wait for the whole replacement.

        PostgreSQL writers touch these tables in different orders, so no lock
        order is safe. Take every lock at once or none: a failed NOWAIT attempt
        releases its partial locks with the savepoint, then retries.

        Raises:
            OperationalError: The tables stayed busy until the timeout.
        """
        if active_dialect(self.session) == "sqlite":
            connection = self.session.connection()
            # Only effective before the transaction starts.
            connection.exec_driver_sql("PRAGMA cache_spill=OFF")
            connection.info[CACHE_SPILL_OFF] = True
            self.session.execute(text("BEGIN IMMEDIATE"))
            return

        statement = text(
            "LOCK TABLE categories, tags, prompts, prompt_shares, prompt_tags, "
            "prompt_versions, prompt_branches IN SHARE ROW EXCLUSIVE MODE NOWAIT"
        )
        deadline = monotonic() + _REPLACEMENT_LOCK_TIMEOUT_SECONDS
        while True:
            try:
                with self.session.begin_nested():
                    self.session.execute(statement)
                return
            except OperationalError as exc:
                busy = getattr(exc.orig, "sqlstate", None) == _LOCK_NOT_AVAILABLE
                if not busy or monotonic() >= deadline:
                    raise
            sleep(_REPLACEMENT_LOCK_RETRY_SECONDS)

    def get_visible(self, user_id: str) -> list[Prompt]:
        """Return every item the user owns, was granted, or that is legacy-public."""
        q = self.active_query()
        return self._apply_visibility_filter(q, user_id, False).all()

    def get_visible_titles(self, user_id: str | None) -> set[str]:
        """Titles of the active prompts (not skills) the user may see.

        Args:
            user_id: Scope as in ``_apply_visibility_filter``
        """
        q = self.session.query(Prompt.title).filter(
            Prompt.trashed_at.is_(None), Prompt.item_type != "skill"
        )
        return {title for (title,) in self._apply_visibility_filter(q, user_id, False)}

    def visible_ids_subquery(self, visible_to_user_id: str | None):
        """Select the ids of active prompts the user may see.

        Args:
            visible_to_user_id: Scope as in ``_apply_visibility_filter``
                (None means every active prompt)
        """
        return self._apply_visibility_filter(
            self.session.query(Prompt.id).filter(Prompt.trashed_at.is_(None)),
            visible_to_user_id,
            False,
        ).scalar_subquery()

    def _apply_visibility_filter(
        self,
        q,
        visible_to_user_id: str | None,
        shared_only: bool,
    ):
        """Apply the owned/shared/legacy-public visibility scope to a query.

        Args:
            q: Base SQLAlchemy query over Prompt
            visible_to_user_id: Scope to this user's owned + shared +
                legacy-public prompts; None leaves the query unscoped
                (admin/anonymous-mode behavior — sees everything)
            shared_only: When True (and visible_to_user_id is set), narrow to
                the explicit-grant branch only, excluding legacy_public and
                owned prompts (the "shared with me" filter)

        Returns:
            The query with the visibility filter applied (or unchanged if
            visible_to_user_id is None)
        """
        if visible_to_user_id is None:
            return q

        # Legacy-public means public to signed-in users, so this must not
        # fall through to the branch below.
        if visible_to_user_id == SIGNED_OUT_VIEWER:
            return q.filter(false())

        shared_subquery = select(PromptShare.prompt_id).where(
            PromptShare.grantee_user_id == visible_to_user_id
        )

        if shared_only:
            return q.filter(Prompt.id.in_(shared_subquery))

        return q.filter(
            or_(
                Prompt.user_id == visible_to_user_id,
                Prompt.legacy_public.is_(True),
                Prompt.id.in_(shared_subquery),
            )
        )

    def _fts_matches(self, query: str):
        """Build the dialect-native FTS hit set for ``query``.

        Returns a selectable of (id, rank) over every item the FTS engine
        matches, to be joined with the visibility and filter criteria so the
        database does the filtering, counting and paging. Lower rank means
        more relevant. Returns ``None`` when the query sanitizes to empty or
        the underlying dialect isn't handled (caller falls back to the
        substring path per FR-010/FR-011).

        Nothing is executed here: the engine rejects an unparseable query when
        a statement using the selectable runs, so callers run that inside
        :meth:`_guard_fts`.
        """
        safe_query = sanitize_fts_query(query)
        if safe_query is None:
            return None

        dialect = active_dialect(self.session)

        if dialect == "sqlite":
            statement = text("""
                SELECT
                    prompts_fts.rowid AS id,
                    bm25(prompts_fts, :w_title, :w_prompt, :w_note) AS rank
                FROM prompts_fts
                WHERE prompts_fts MATCH :match_expr
                """).bindparams(
                w_title=_RANK_WEIGHT_TITLE,
                w_prompt=_RANK_WEIGHT_PROMPT,
                w_note=_RANK_WEIGHT_NOTE,
                match_expr=safe_query.to_fts5_match(),
            )
            # MATERIALIZED: if SQLite flattens this into the outer query,
            # bm25() is evaluated outside the FTS scan and fails.
            return (
                statement.columns(id=Integer, rank=Float)
                .cte("fts_hits")
                .prefix_with("MATERIALIZED")
            )

        if dialect == "postgresql":
            # ts_rank is higher-is-better; negate so both dialects sort
            # ascending by "rank". Not materialized, so PostgreSQL ranks only
            # the rows that pass the outer filters.
            statement = text("""
                SELECT
                    id,
                    -ts_rank(search_vector, to_tsquery('simple', :tsquery)) AS rank
                FROM prompts
                WHERE search_vector @@ to_tsquery('simple', :tsquery)
                """).bindparams(tsquery=safe_query.to_tsquery())
            return statement.columns(id=Integer, rank=Float).subquery("fts_hits")

        return None

    def _fts_snippets(self, query: str, ids: list[int]) -> dict[int, str]:
        """Return the highlighted excerpt for each of ``ids`` that has one.

        ``ids`` must already be filtered for visibility: this reads whatever it
        is given.
        """
        safe_query = sanitize_fts_query(query)
        if safe_query is None or not ids:
            return {}

        if active_dialect(self.session) == "sqlite":
            # Snippet from the "prompt" body column (index 1 of title,prompt,note).
            snippet_col, start_sel, end_sel, ellipsis, tokens = fts5_snippet_args(1)
            statement = text("""
                SELECT
                    prompts_fts.rowid AS id,
                    snippet(prompts_fts, :snippet_col, :start_sel, :end_sel, :ellipsis, :tokens) AS snippet
                FROM prompts_fts
                WHERE prompts_fts MATCH :match_expr AND prompts_fts.rowid IN :ids
                """)
            params = {
                "snippet_col": snippet_col,
                "start_sel": start_sel,
                "end_sel": end_sel,
                "ellipsis": ellipsis,
                "tokens": tokens,
                "match_expr": safe_query.to_fts5_match(),
            }
        else:
            statement = text("""
                SELECT
                    id,
                    ts_headline(
                        'simple', prompt, to_tsquery('simple', :tsquery), :headline_opts
                    ) AS snippet
                FROM prompts
                WHERE id IN :ids
                """)
            params = {
                "tsquery": safe_query.to_tsquery(),
                "headline_opts": ts_headline_options(),
            }
        lookup = statement.bindparams(bindparam("ids", expanding=True)).columns(
            id=Integer, snippet=String
        )

        snippets: dict[int, str] = {}
        for batch in batched(ids, _ID_BATCH_SIZE, strict=False):
            rows = self.session.execute(lookup, {**params, "ids": list(batch)})
            for row in rows:
                # Both engines return an excerpt of the body column even when
                # the match was only in title/note; only surface it as
                # match_context when it actually contains a highlighted hit.
                if row.snippet and MATCH_START in row.snippet:
                    snippets[row.id] = row.snippet
        return snippets

    def _apply_common_filters(
        self,
        q,
        category: str | None,
        tags: list[str] | None,
        favorite: bool | None,
        visible_to_user_id: str | None,
        shared_only: bool,
        item_type: str | None = None,
    ):
        """Apply category/tags/favorite/visibility/type filters shared by search() and count().

        ``item_type`` is ``'prompt'``, ``'skill'`` or None for every item.
        """
        if item_type is not None:
            q = q.filter(Prompt.item_type == item_type)

        if category:
            q = q.join(Prompt.category).filter(Category.name == category)

        if tags:
            # A subquery of ids rather than a join with DISTINCT: PostgreSQL
            # rejects DISTINCT with ORDER BY expressions it does not select.
            tagged = (
                select(prompt_tags.c.prompt_id)
                .join(Tag, Tag.id == prompt_tags.c.tag_id)
                .where(Tag.name.in_(tags))
            )
            q = q.filter(Prompt.id.in_(tagged))

        if favorite is not None:
            q = q.filter(Prompt.favorite == favorite)
            if visible_to_user_id is not None:
                q = q.filter(Prompt.user_id == visible_to_user_id)
        else:
            q = self._apply_visibility_filter(q, visible_to_user_id, shared_only)

        return q

    def _apply_substring_query_filter(self, q, query: str, case_sensitive: bool):
        """Match ``query`` literally anywhere in the title, body, or note.

        Used by partial search and as the full-text fallback. ``instr`` and
        ``strpos`` have no wildcards, so the query needs no escaping.
        """
        if active_dialect(self.session) == "sqlite":
            position = func.instr
            lower = func.pv_lower
            if not case_sensitive:
                # SQLite's lower() and LIKE only fold ASCII; PostgreSQL folds
                # all letters, so register Python's to get the same matches.
                connection = self.session.connection().connection.driver_connection
                assert connection is not None  # a live session has a driver
                connection.create_function(
                    "pv_lower",
                    1,
                    lambda value: None if value is None else value.lower(),
                    deterministic=True,
                )
        else:
            position = func.strpos
            lower = func.lower

        def fold(value):
            return value if case_sensitive else lower(value)

        columns = (Prompt.title, Prompt.prompt, Prompt.note)
        return q.filter(
            or_(*(position(fold(column), fold(query)) > 0 for column in columns))
        )

    def _guard_fts(self, lookup: Callable[[], _FtsPage | None]) -> _FtsPage | None:
        """Run a native full-text lookup once and decide on fallback.

        Returns the lookup's page (possibly empty: a valid query nothing
        matches), or ``None`` when the caller must use substring matching — the
        query sanitized to empty, or the engine raised an operational/parse
        error (FR-010/FR-011).

        On PostgreSQL a failed statement aborts the surrounding transaction,
        so the lookup runs in a SAVEPOINT that is rolled back on error and the
        fallback queries can still run.
        """
        try:
            if active_dialect(self.session) == "postgresql":
                with self.session.begin_nested():
                    return lookup()
            return lookup()
        except (OperationalError, ProgrammingError) as exc:
            reason = _fts_syntax_error_reason(exc)
            if reason is not None:
                # An ordinary user query the engine cannot parse: expected, so
                # one quiet line with no traceback.
                logger.info(
                    "FTS query not parseable; falling back to substring search: %s",
                    reason,
                )
            else:
                logger.error(
                    "FTS query failed; falling back to substring search",
                    exc_info=True,
                )
            return None

    def _full_text_page(
        self,
        query: str,
        category: str | None,
        tags: list[str] | None,
        favorite: bool | None,
        limit: int | None,
        offset: int,
        case_sensitive: bool,
        visible_to_user_id: str | None,
        shared_only: bool,
        ranked: bool,
        item_type: str | None,
        with_total: bool,
        with_rows: bool,
        sort: str | None,
    ) -> _FtsPage | None:
        """Filter, count, order and slice the full-text hits in the database.

        Returns ``None`` when there is no hit set to use (see
        :meth:`_fts_matches`). Arguments are those of :meth:`_search_page`.
        """
        hits = self._fts_matches(query)
        if hits is None:
            return None

        q = self.session.query(Prompt.id)
        # A visibility scope reads each row, so let SQLite look up only the
        # hits. Unscoped searches stay with the planner: its covering index on
        # trashed_at spares reading every row of a broad search.
        if visible_to_user_id is not None and active_dialect(self.session) == "sqlite":
            q = q.select_from(
                _LeftDrivenJoin(hits, Prompt.__table__, hits.c.id == Prompt.id)
            )
        else:
            q = q.join(hits, hits.c.id == Prompt.id)
        q = q.filter(Prompt.trashed_at.is_(None))
        q = self._apply_common_filters(
            q, category, tags, favorite, visible_to_user_id, shared_only, item_type
        )
        # Relevance, then id so OFFSET/LIMIT pagination is stable (FR-014).
        order = (hits.c.rank, Prompt.id) if ranked else self._sort_clauses(sort)

        if case_sensitive:
            if with_rows:
                q = q.order_by(*order)
            return self._case_sensitive_page(
                q, query, limit, offset, with_rows=with_rows
            )

        if not with_rows:
            return _FtsPage([], {}, q.count())

        page = q.order_by(*order)
        if with_total:
            # Counted by the same statement, so page and total cannot disagree.
            page = page.add_columns(func.count().over().label("total"))
        page = page.offset(offset)
        if limit:
            page = page.limit(limit)
        rows = page.all()
        ids = [row.id for row in rows]
        total = 0
        if with_total:
            # A page past the end has no row to carry the total.
            total = rows[0].total if rows else q.count() if offset else 0
        # Snippets highlight hits in any case, so omit them when case matters.
        snippets = self._fts_snippets(query, ids) if ranked else {}
        return _FtsPage(ids, snippets, total)

    def _case_sensitive_page(
        self, q, query: str, limit: int | None, offset: int, *, with_rows: bool
    ) -> _FtsPage:
        """Narrow the ordered hits of ``q`` to those matching ``query``'s case.

        The index ignores case, so every candidate's text is checked here. Only
        the text columns are read, a batch at a time, and no ORM objects.
        """
        pattern = case_sensitive_word_pattern(query)
        ids: list[int] = []
        total = 0
        candidates = q.add_columns(Prompt.title, Prompt.prompt, Prompt.note)
        for row in candidates.yield_per(_SCAN_BATCH_SIZE):
            if not pattern or not any(
                pattern.search(unicodedata.normalize("NFC", value or ""))
                for value in (row.title, row.prompt, row.note)
            ):
                continue
            if with_rows and total >= offset and (not limit or len(ids) < limit):
                ids.append(row.id)
            total += 1
        return _FtsPage(ids, {}, total)

    def _load_in_order(self, ids: list[int], options: tuple = ()) -> list[Prompt]:
        """Load the prompts for ``ids``, keeping the order of ``ids``."""
        found = {
            prompt.id: prompt
            for batch in batched(ids, _ID_BATCH_SIZE, strict=False)
            for prompt in self.get_by_ids(list(batch), options=options)
        }
        return [found[prompt_id] for prompt_id in ids if prompt_id in found]

    def _substring_query(
        self,
        query: str | None,
        category: str | None,
        tags: list[str] | None,
        favorite: bool | None,
        case_sensitive: bool,
        visible_to_user_id: str | None,
        shared_only: bool,
        item_type: str | None,
    ):
        """Build the unfiltered, partial-search, or FTS fallback query."""
        q = self.active_query()
        if query:
            q = self._apply_substring_query_filter(q, query, case_sensitive)
        return self._apply_common_filters(
            q, category, tags, favorite, visible_to_user_id, shared_only, item_type
        )

    @staticmethod
    def _sort_clauses(sort: str | None) -> list:
        """ORDER BY terms for a library sort; the id keeps paging stable."""
        if sort == "created":
            return [Prompt.created_at.desc(), Prompt.id.desc()]
        if sort == "title":
            return [func.lower(Prompt.title), Prompt.id]
        return [
            Prompt.updated_at.desc().nullslast(),
            Prompt.created_at.desc(),
            Prompt.id.desc(),
        ]

    def _search_page(
        self,
        query: str | None,
        category: str | None,
        tags: list[str] | None,
        favorite: bool | None,
        limit: int | None,
        offset: int,
        case_sensitive: bool,
        visible_to_user_id: str | None,
        shared_only: bool,
        ranked: bool,
        item_type: str | None,
        partial: bool,
        with_total: bool,
        with_rows: bool = True,
        sort: str | None = None,
        with_relations: bool = False,
    ) -> SearchPage:
        """Build one page (and optionally the total) from a single criteria set.

        An explicit ``sort`` replaces both the relevance order and the default
        updated-first order.
        """
        if sort is not None:
            ranked = False
        options = _list_relations() if with_relations else ()
        offset = min(offset, _MAX_SQL_OFFSET)

        if query and not partial:
            found = self._guard_fts(
                lambda: self._full_text_page(
                    query,
                    category,
                    tags,
                    favorite,
                    limit,
                    offset,
                    case_sensitive,
                    visible_to_user_id,
                    shared_only,
                    ranked,
                    item_type,
                    with_total,
                    with_rows,
                    sort,
                )
            )
            if found is not None:
                return SearchPage(
                    [
                        (prompt, found.snippets.get(prompt.id))
                        for prompt in self._load_in_order(found.ids, options)
                    ],
                    found.total,
                )

        q = self._substring_query(
            query,
            category,
            tags,
            favorite,
            case_sensitive,
            visible_to_user_id,
            shared_only,
            item_type,
        )
        total = q.count() if with_total else 0
        if not with_rows:
            return SearchPage([], total)
        # Order must come before limit/offset
        q = q.order_by(*self._sort_clauses(sort)).options(*options)
        q = q.offset(offset)
        if limit:
            q = q.limit(limit)
        return SearchPage([(p, None) for p in q.all()], total)

    def search_page(
        self,
        query: str | None = None,
        category: str | None = None,
        tags: list[str] | None = None,
        favorite: bool | None = None,
        limit: int | None = None,
        offset: int = 0,
        case_sensitive: bool = False,
        visible_to_user_id: str | None = None,
        shared_only: bool = False,
        ranked: bool = True,
        item_type: str | None = None,
        partial: bool = False,
        sort: str | None = None,
        with_relations: bool = False,
    ) -> SearchPage:
        """Return one page of results and the total for the same criteria.

        Rows, snippets and total come from one criteria set and one
        full-text lookup/fallback decision, so they cannot disagree. Empty and
        out-of-range pages still report the real total. Arguments are those of
        :meth:`search`, plus ``with_relations``: also load each row's category,
        tags, owner and skill package, in a fixed number of queries.
        """
        return self._search_page(
            query,
            category,
            tags,
            favorite,
            limit,
            offset,
            case_sensitive,
            visible_to_user_id,
            shared_only,
            ranked,
            item_type,
            partial,
            with_total=True,
            sort=sort,
            with_relations=with_relations,
        )

    def search(
        self,
        query: str | None = None,
        category: str | None = None,
        tags: list[str] | None = None,
        favorite: bool | None = None,
        limit: int | None = None,
        offset: int = 0,
        case_sensitive: bool = False,
        visible_to_user_id: str | None = None,
        shared_only: bool = False,
        ranked: bool = True,
        item_type: str | None = None,
        partial: bool = False,
    ) -> list[tuple[Prompt, str | None]]:
        """Search prompts with multiple filters (rows only; see search_page()).

        Args:
            query: Text search in title, prompt content, and note
            category: Filter by category name
            tags: Filter by tag names (prompts with ANY of these tags)
            favorite: Filter by favorite status. When combined with
                visible_to_user_id, restricted to owned prompts only —
                favorite is the owner's personal preference, so shared and
                legacy-public prompts never match it for a recipient.
            limit: Maximum number of results
            offset: Number of results to skip
            case_sensitive: Match capitalization too (no snippet)
            visible_to_user_id: Scope results to this user's owned + shared +
                legacy-public prompts (None = unscoped, e.g. admin)
            shared_only: Narrow to prompts explicitly shared with
                visible_to_user_id (excludes legacy_public and owned)
            ranked: Order by relevance (default True). False orders by most
                recently updated. Does not change which rows match.
            item_type: ``'prompt'``, ``'skill'`` or None for every item
            partial: Match the query as a substring (no ranking/snippet)
                instead of as whole words

        Returns:
            List of (Prompt, match_context) tuples. ``match_context`` is a
            snippet with ``[[MATCH]]``/``[[/MATCH]]`` sentinels around hits,
            or None (no body snippet, ranked=False, case_sensitive=True or
            partial=True).
        """
        return self._search_page(
            query,
            category,
            tags,
            favorite,
            limit,
            offset,
            case_sensitive,
            visible_to_user_id,
            shared_only,
            ranked,
            item_type,
            partial,
            with_total=False,
        ).items

    def count(
        self,
        query: str | None = None,
        category: str | None = None,
        tags: list[str] | None = None,
        favorite: bool | None = None,
        case_sensitive: bool = False,
        visible_to_user_id: str | None = None,
        shared_only: bool = False,
        ranked: bool = True,
        item_type: str | None = None,
        partial: bool = False,
    ) -> int:
        """Count prompts matching the same criteria as search().

        Count-only entry point (statistics, import/export); arguments are those
        of :meth:`search`. Request paths that also need rows use
        :meth:`search_page`.
        """
        return self._search_page(
            query,
            category,
            tags,
            favorite,
            None,
            0,
            case_sensitive,
            visible_to_user_id,
            shared_only,
            ranked,
            item_type,
            partial,
            with_total=True,
            with_rows=False,
        ).total

    def get_with_relationships(
        self, prompt_id: int, *, visible_to_user_id: str | None = None
    ) -> Prompt | None:
        """Get a prompt with all relationships eagerly loaded.

        This method eagerly loads category, tags, versions, branches, and user
        to avoid N+1 query problems.

        Args:
            prompt_id: Prompt ID
            visible_to_user_id: Restrict the lookup to prompts visible to this user

        Returns:
            Prompt with all relationships loaded, or None if not found
        """
        query = self.active_query().filter(Prompt.id == prompt_id)
        return (
            self._apply_visibility_filter(query, visible_to_user_id, False)
            .options(
                joinedload(Prompt.category),
                joinedload(Prompt.tags),
                joinedload(Prompt.versions),
                joinedload(Prompt.branches),
                joinedload(Prompt.user),
            )
            .first()
        )

    def get_by_category(self, category_name: str) -> list[Prompt]:
        """Get all prompts in a specific category.

        Args:
            category_name: Category name

        Returns:
            List of prompts in the category
        """
        return (
            self.active_query()
            .join(Category)
            .filter(Category.name == category_name)
            .all()
        )

    def get_by_tag(self, tag_name: str) -> list[Prompt]:
        """Get all prompts with a specific tag.

        Args:
            tag_name: Tag name

        Returns:
            List of prompts with the tag
        """
        return self.active_query().join(Prompt.tags).filter(Tag.name == tag_name).all()

    def get_favorites(self, limit: int | None = None) -> list[Prompt]:
        """Get all favorited prompts.

        Args:
            limit: Maximum number of results

        Returns:
            List of favorited prompts
        """
        q = self.active_query().filter(Prompt.favorite == True)
        if limit:
            q = q.limit(limit)
        return q.all()

    def set_favorite(self, prompt_id: int, favorite: bool) -> Prompt | None:
        """Set favorite status for a prompt.

        Args:
            prompt_id: Prompt ID
            favorite: New favorite status

        Returns:
            Updated prompt or None if not found
        """
        return self.update(prompt_id, favorite=favorite)

    def add_tag(self, prompt_id: int, tag: Tag) -> Prompt | None:
        """Add a tag to a prompt.

        Args:
            prompt_id: Prompt ID
            tag: Tag object to add

        Returns:
            Updated prompt or None if not found
        """
        prompt = self.get_by_id(prompt_id)
        if prompt and tag not in prompt.tags:
            prompt.tags.append(tag)
            self.session.flush()
        return prompt

    def remove_tag(self, prompt_id: int, tag: Tag) -> Prompt | None:
        """Remove a tag from a prompt.

        Args:
            prompt_id: Prompt ID
            tag: Tag object to remove

        Returns:
            Updated prompt or None if not found
        """
        prompt = self.get_by_id(prompt_id)
        if prompt and tag in prompt.tags:
            prompt.tags.remove(tag)
            self.session.flush()
        return prompt

    def create_with_tags(self, tags: list[Tag], **kwargs) -> Prompt:
        """Create a prompt and attach tags in one flush.

        Args:
            tags: Tag objects to attach to the new prompt
            **kwargs: Prompt model attributes

        Returns:
            The created Prompt (flushed, ID populated)
        """
        prompt = Prompt(**kwargs)
        prompt.tags = tags
        self.session.add(prompt)
        self.session.flush()
        return prompt

    def apply_update(self, instance: Prompt, tags: list[Tag], **kwargs) -> Prompt:
        """Apply field updates and tag assignment to an existing prompt, then flush.

        Args:
            instance: Prompt instance to update (already loaded/attached)
            tags: New tag list to assign
            **kwargs: Fields to set on the prompt

        Returns:
            The updated Prompt
        """
        # Write every supplied value and lock the prompt row before loading its
        # tags. A concurrent edit may have changed values already in this session.
        values = {getattr(Prompt, field): value for field, value in kwargs.items()}
        self.session.query(Prompt).filter_by(id=instance.id).update(
            values, synchronize_session=False
        )
        self.session.expire(instance)
        instance.tags = tags
        self.session.flush()
        return instance

    def create_main_branch(self, prompt_id: int, version_id: str) -> PromptBranch:
        """Create the initial "main" branch pointer for a prompt.

        Args:
            prompt_id: Prompt ID
            version_id: Version ID the branch should point to

        Returns:
            The created PromptBranch
        """
        branch = PromptBranch(
            prompt_id=prompt_id,
            branch_name="main",
            current_version_id=version_id,
        )
        self.session.add(branch)
        return branch

    def get_by_ids(self, prompt_ids: list[int], *, options: tuple = ()) -> list[Prompt]:
        """Get multiple prompts by ID.

        Args:
            prompt_ids: List of prompt IDs
            options: Loader options for relationships the caller will read

        Returns:
            List of found prompts (may be fewer than requested IDs)
        """
        query = self.active_query().options(*options)
        return query.filter(Prompt.id.in_(prompt_ids)).all()

    def bulk_update_tags(
        self,
        prompts: list[Prompt],
        tags_to_add: list[Tag] | None = None,
        tags_to_remove: list[Tag] | None = None,
    ) -> None:
        """Add and/or remove tags across multiple prompts in one pass.

        Args:
            prompts: Prompts to update
            tags_to_add: Tags to attach if not already present
            tags_to_remove: Tags to detach if present
        """
        tags_to_add = tags_to_add or []
        tags_to_remove = tags_to_remove or []
        for prompt in prompts:
            for tag in tags_to_add:
                if tag not in prompt.tags:
                    prompt.tags.append(tag)
            for tag in tags_to_remove:
                if tag in prompt.tags:
                    prompt.tags.remove(tag)
        self.session.flush()

    def get_statistics(self) -> dict[str, int]:
        """Get item statistics.

        Returns:
            Dictionary with statistics:
            - total: Total number of items (prompts and skills)
            - prompt_count: Number of prompts
            - skill_count: Number of skills
            - favorites: Number of favorited items
            - with_versions: Number of prompts with version history
        """
        total = self.count()
        skill_count = self.count(item_type="skill")
        favorites = self.active_query().filter(Prompt.favorite == True).count()

        # Count prompts that have at least one version
        with_versions = self.active_query().filter(Prompt.versions.any()).count()

        return {
            "total": total,
            "prompt_count": total - skill_count,
            "skill_count": skill_count,
            "favorites": favorites,
            "with_versions": with_versions,
        }
