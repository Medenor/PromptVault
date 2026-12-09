# Client SDKs, GraphQL, API gateway and developer portal

PromptVault does not publish client SDKs (Python, JavaScript), a GraphQL endpoint, an API gateway, a hosted developer portal, a Postman collection or an interactive playground.

## Why this is out of scope

Each of these is a second public surface to keep in step with the REST API, with its own versioning, tests and documentation. A GraphQL layer would duplicate the access rules that the REST routes already enforce, and an API gateway assumes multi-service deployment, which PromptVault does not have. Client SDKs go stale unless someone releases them every time the API changes.

What users need is served by the REST API itself: the OpenAPI docs that FastAPI already serves at `/docs` and `/redoc`, API keys for scripts, and a clear versioning policy once a breaking change is actually needed. Any SDK a user writes against that spec is their own code, not a project commitment.

## What remains in scope

- OpenAPI tags, docstrings and response examples on the existing routes.
- API keys for automation, as an alternative to JWTs.
- `/api/v1` versioning, only when a breaking change requires it.

## Prior requests

- #20: "API Documentation & Developer Portal". Rejected for the SDKs, GraphQL, gateway, developer portal, playground and Postman items. The OpenAPI, API-key and versioning items remain open in #20.
