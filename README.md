# PolicyGate

PolicyGate is a developer-focused AI request security gateway. The MVP inspects text prompts before they reach an AI provider and applies configured allow, redact, or block decisions. Provider response inspection is intentionally not part of the MVP; provider responses will be returned unchanged to chat.

## Technology

- React + Vite + JavaScript frontend
- Node.js + Express + JavaScript ES modules backend
- MongoDB + Mongoose
- Vitest and Supertest

This is a modular monolith. The frontend and backend run as separate development processes from one npm workspace repository. The live Gateway uses a Mock Provider; Simulation and the Security Test Bench reuse the same prompt-security engines without contacting providers.

## Requirements

- Node.js 20 or newer
- npm
- MongoDB for database-backed features (the API can start without it and reports the database as disconnected)

## Local setup

1. Copy `.env.example` to `.env` and update `MONGODB_URI` for your local MongoDB instance. `SESSION_SECRET` is reserved for session work in a later milestone; it is not currently used.
2. Install dependencies with `npm install`.
3. Start both development servers with `npm run dev`.
4. Open the Vite URL shown in the terminal (normally `http://localhost:5173`). The API listens at `http://localhost:4000`.

The dashboard reports API and database connectivity from the backend health endpoint. No demo policies, request totals, or database records are fabricated. Gateway responses are explicitly identified as synthetic Mock Provider output. Simulation, Security Test Bench, and Audit Logs are implemented; Chat remains not implemented.

## Useful commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run frontend and backend together |
| `npm run build` | Build the frontend for production |
| `npm test` | Run backend and frontend tests |
| `npm run check` | Run backend JavaScript syntax checks |
| `npm run dev --workspace backend` | Run only the API |
| `npm run dev --workspace frontend` | Run only the frontend |
| `npm run seed:default-policy --workspace backend` | Create the example policy once (requires a reachable `MONGODB_URI`) |

## Policy management

The Policies page reads and writes MongoDB-backed policies through `GET /api/policies`, `GET /api/policies/:id`, `POST /api/policies`, `PUT /api/policies/:id`, `PATCH /api/policies/:id/status`, and `DELETE /api/policies/:id`. The pure Policy Evaluation Engine is implemented in `backend/src/modules/policies/policyEngine.js`; it accepts detection findings and normalized policy objects directly, without database, HTTP, or logging dependencies. The live Gateway enforces these decisions before its Mock Provider call.

The evaluator ignores disabled policies and rules and applies `BLOCK > REDACT > ALLOW`. It reports all matching policy/rule references, unmatched finding categories, and a winning reference. Equal winning actions are resolved by ascending policy ID and then rule ID. Matched reference output is ordered by category, finding offsets, policy ID, rule ID, then action precedence. Its output copies only category, offsets, detector, and confidence from findings; it never copies the raw `match` value. Default outcomes are `NO_FINDINGS` (ALLOW), `POLICY_NOT_CONFIGURED` (BLOCK), and `NO_MATCHING_RULE` (ALLOW with unmatched categories). The Gateway, Simulation, and Test Bench all reuse this evaluator.

## Sanitization Engine

`sanitizeText({ text, findings, decision })` is a pure module contract used by Gateway, Simulation, and Test Bench. It consumes original text, Detection Engine findings (including verified match spans), and the Policy Engine decision with `decision`, `reasonCode`, and `matchedRules`. The result contains `status` (`ALLOWED`, `SANITIZED`, or `BLOCKED`), a reason code, `sanitizedText`, replacement flag/counts, safe placeholder metadata, and an explanation. `sanitizedText` is `null` for `BLOCKED`, so a blocked request cannot accidentally be treated as approved text.

For REDACT decisions, the effective action is the strongest matching rule per finding category. Placeholders are assigned in text order, repeated identical values in one category reuse a placeholder, and different values receive distinct category-numbered placeholders. Original values are kept only in local calculation state and are not returned, logged, or persisted. Invalid spans are rejected, and overlapping findings involving a redaction are rejected rather than risking accidental modification of an ALLOW span. The Gateway uses this module before invoking its provider adapter; Simulation and Test Bench use it without a provider.

## Gateway and Mock Provider

`POST /api/gateway/chat` accepts `{ "message": "..." }` (text only, up to 100,000 characters). It loads policies from the policy service, runs detection and policy evaluation, blocks when required, sanitizes REDACT decisions, and only then calls the provider adapter. Policy loading, detection, evaluation, and sanitization failures stop the request before provider invocation. The initial adapter is the deterministic `mock` provider; it reports the received prompt length and never echoes prompt content. The endpoint returns the decision and safe replacement metadata, not the original prompt, findings, or approved prompt. BLOCKED responses contain no provider or response field. No real provider, key handling, response inspection, or prompt persistence is implemented.

## Policy Simulation

`POST /api/simulation/run` accepts a message and exactly one policy source: `policyIds` to select saved policies, or `policies` for temporary unsaved policy objects. Saved policies are loaded through the policy service and normalized into an in-memory copy; temporary rules are validated with the policy management validator and exist only for that request. The service reuses the shared Detection, Policy Evaluation, and Sanitization Engines. It has no provider dependency and never writes policies, prompts, or findings. Responses include safe finding metadata and rule references, never the raw matched text. A redacted preview is returned only when it contains no detected raw finding values; otherwise `previewOmitted` explains why the preview was withheld. Simulation results describe a preview under the selected current rules and detector version, not a guarantee about future live enforcement.

## Security Test Bench

`GET /api/test-bench/suite` returns only built-in case descriptions, groups, IDs, expectations, and count; synthetic prompts remain server-side. `POST /api/test-bench/run` accepts exactly one policy source (`policyIds` or temporary `policies`) and runs each case independently through the Simulation service. Results compare expected and actual decisions and, when specified, exact detection/replacement category lists. Additional categories fail that case. Aggregate counts separate passed, failed, and execution-error cases, with pass rate calculated from all cases. Disabled-policy, disabled-rule, and unmatched-category regression cases use explicitly labeled built-in policy scenarios; the other cases use the selected policy source. No providers are called, policies are not changed, and test runs are not persisted. Passing this small synthetic suite is not proof of production security.

The example-policy seed command creates one policy identified by a hidden stable seed key. Re-running it leaves the existing record untouched, including administrator edits. The backend selects explicit database names using `MONGODB_DATABASE` and `MONGODB_TEST_DATABASE`, even if an Atlas URI has no database path. Configure a separate `MONGODB_TEST_URI` to run database-backed API integration tests. If unset, those tests only attempt the local test database; they never use the application database URI implicitly. The integration suite refuses to run if the configured database names match.

## Detection Engine

`POST /api/detection/scan` accepts `{ "text": "..." }` and returns `{ "count": n, "findings": [...] }`. Findings contain category, detector, JavaScript string offsets, the matched text, and a rule-based confidence. The endpoint is for development/testing only and is not mounted when `NODE_ENV=production`; it does not evaluate policies, modify prompts, persist findings, or call a provider. Text over 100,000 characters is rejected.

The current detectors are deterministic pattern checks. Email matches are syntactically validated but not checked for deliverability. Phone coverage includes Indian mobile shapes, several country calling codes, and explicitly contextualized unformatted Indian mobile numbers; it is not a complete numbering-plan validator. API key patterns cover selected recognizable formats and high-entropy assignments; they cannot recognize every provider or custom key. Password detection requires an explicit password-like field assignment and does not identify arbitrary prose disclosures. Detection results can contain raw matched values, so callers must avoid logging or persisting them. No detector provides complete prompt-injection protection.

When findings overlap, the engine resolves them deterministically by confidence descending, category priority for equal confidence (`API_KEY`, `PASSWORD`, `EMAIL`, `PHONE`), longer span, earlier start, then detector ID. Surviving findings are returned in source order. The scan controller returns matches only in its response and does not log or persist them.

Run `npm run evaluate:detection --workspace backend` to measure precision and recall against a small 44-case synthetic fixture dataset. These measurements are for regression checks only and are not production accuracy claims.

## Health endpoint

`GET /api/health` returns API status, MongoDB connection state, and a timestamp. A disconnected or unconfigured database is reported as `degraded`; the endpoint does not claim MongoDB is available when it is not.

## Environment and security

`.env` is ignored by Git. Do not commit credentials. Provider-key session handling is not implemented in this foundation milestone; the finalized design keeps keys in server memory for the active session and never stores them in MongoDB, browser local storage, or audit events. Process restart clears that memory, and multiple server instances would not share it.

The API uses Helmet, explicit CORS origin configuration, a JSON body limit, a baseline rate limit, JSON request validation foundations, and centralized safe error responses. These are foundational controls, not a complete security review. Detection has documented limitations and must not be represented as completely preventing prompt injection.

## Secure audit logs

Only live `POST /api/gateway/chat` requests are audited. Gateway enforcement runs first and then attempts one best-effort MongoDB audit write. A failed write never changes a BLOCK decision or retries/calls a provider; a completed Gateway response includes `auditStatus: "UNAVAILABLE"` when persistence failed. Gateway processing errors are recorded as safe `ERROR` events when storage is available. Simulation and Security Test Bench executions are never persisted.

Audit records contain a generated event ID, request correlation ID, timestamp, outcome/decision/reason code, detected categories, safe policy/rule references and versions, provider name/type when available, replacement counts, processing duration, and safe error code. An explicit allowlist is used for both persistence and API serialization. Prompts, sanitized prompts, findings/matches, placeholder mappings, provider responses, user identity, stack traces, and credentials are excluded by schema and service projection. `GET /api/audit` supports page/pageSize (maximum 100), outcome/status, decision, category, from, and to filters; `GET /api/audit/:id` returns safe event details.

Audit Logs currently have no authentication or role-based access control. Anyone able to reach this API can review stored operational metadata; deploy only behind trusted network controls until authentication and authorization are implemented. Best-effort auditing also means an unavailable database can leave a request without a durable audit record.

## Current milestone and next work

Milestones 1–9 provide project foundations, MongoDB policy management, the Detection Engine, the pure Policy Evaluation Engine, the pure Sanitization Engine, live Gateway orchestration with the Mock Provider, Policy Simulation, the Security Test Bench, and secure best-effort audit logging. Real provider integration and response inspection remain future work. Continue with the approved ten-milestone roadmap in `AGENTS.md`.
