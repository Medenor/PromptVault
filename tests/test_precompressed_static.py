# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Serving the gzip copies of the built bundles (#357)."""

import gzip

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.web.utils.precompressed_static import PrecompressedStaticFiles

SOURCE = b"console.log('bundle');\n" * 200


@pytest.fixture
def client(tmp_path):
    (tmp_path / "app.js").write_bytes(SOURCE)
    (tmp_path / "app.js.gz").write_bytes(gzip.compress(SOURCE))
    (tmp_path / "font.woff2").write_bytes(b"font")
    app = FastAPI()
    app.mount("/dist", PrecompressedStaticFiles(directory=tmp_path), name="dist")
    with TestClient(app) as test_client:
        yield test_client


@pytest.mark.parametrize("accept", ["gzip", "br, gzip;q=0.8", "GZIP, deflate"])
def test_gzip_copy_is_sent_with_the_original_type(client, accept):
    response = client.get("/dist/app.js", headers={"Accept-Encoding": accept})

    assert response.headers["content-encoding"] == "gzip"
    assert response.headers["vary"] == "Accept-Encoding"
    assert response.headers["content-type"].startswith("text/javascript")
    assert int(response.headers["content-length"]) < len(SOURCE)
    assert response.content == SOURCE


@pytest.mark.parametrize(
    "accept", ["identity", "", "br", "gzip;q=0", "gzip;q=nonsense"]
)
def test_identity_when_gzip_is_not_accepted(client, accept):
    response = client.get("/dist/app.js", headers={"Accept-Encoding": accept})

    assert "content-encoding" not in response.headers
    assert response.headers["vary"] == "Accept-Encoding"
    assert response.content == SOURCE


def test_each_encoding_revalidates_with_its_own_etag(client):
    compressed = client.get("/dist/app.js", headers={"Accept-Encoding": "gzip"})
    plain = client.get("/dist/app.js", headers={"Accept-Encoding": "identity"})
    assert compressed.headers["etag"] != plain.headers["etag"]

    again = client.get(
        "/dist/app.js",
        headers={
            "Accept-Encoding": "gzip",
            "If-None-Match": compressed.headers["etag"],
        },
    )

    assert again.status_code == 304
    assert again.headers["vary"] == "Accept-Encoding"


def test_range_requests_read_the_file_itself(client):
    response = client.get(
        "/dist/app.js",
        headers={"Accept-Encoding": "gzip", "Range": "bytes=0-6"},
    )

    assert response.status_code == 206
    assert "content-encoding" not in response.headers
    assert response.content == SOURCE[:7]


def test_files_without_a_copy_are_unchanged(client):
    response = client.get("/dist/font.woff2", headers={"Accept-Encoding": "gzip"})

    assert response.content == b"font"
    assert "content-encoding" not in response.headers
    assert "vary" not in response.headers
    assert client.get("/dist/missing.js").status_code == 404
