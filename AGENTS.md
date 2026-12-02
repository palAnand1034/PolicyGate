# PolicyGate Project Instructions

## Project purpose

PolicyGate is a developer-focused AI request security gateway. It inspects user prompts before they reach an AI provider and applies configurable allow, redact, or block policies. The initial MVP supports text-only interactions and one provider.

## Agreed technology and architecture

- Frontend: React and JavaScript, built with Vite.
- Backend: Node.js, Express, and JavaScript ES modules.
- Database: MongoDB with Mongoose.
- API: REST/JSON.
- Tests: Vitest and Supertest.
- Use a modular monolith. Keep HTTP handling separate from business logic.
- Do not use TypeScript unless explicitly requested.
- Keep Detection Engine, Policy Engine, Sanitization Engine, AI Gateway, Provider Adapter, Audit Service, Policy Simulation, and Automated Security Test Bench as distinct logical modules.
- Simulation and Test Bench must reuse the same detection, policy, and sanitization logic used by the live Gateway.
- Develop and test with a Mock AI Provider before integrating one real provider.

## MVP behavior

- Inspect user prompts before sending them to the provider.
- Enforce allow, redact, or block decisions before provider calls.
- Do not implement mandatory AI response inspection in the MVP. Return the provider response unchanged to chat. Keep a clear extension point for future response inspection.
- Simulation must not call a provider. The Test Bench must use shared security logic and may use the Mock Provider only when testing the provider path.
- Support text only. Do not add file uploads, media processing, browser extensions, network interception, microservices, Kubernetes, or unnecessary infrastructure.

## Security requirements

- Never hardcode API keys, passwords, or secrets. Keep application secrets in environment variables and never commit `.env` files.
- Provider API keys must stay server-side in memory for the active session. Never store them in MongoDB, browser local storage, or audit logs.
- Do not log raw prompts, sensitive values, provider responses, or API keys. Audit records contain decisions, detection categories, and safe metadata only.
- Validate incoming data, limit request sizes, use appropriate rate limiting, and handle provider errors safely.
- Use secure session cookie settings in production and document in-memory session limitations (process restart clears keys; multiple instances do not share memory).
- Do not claim complete protection against prompt injection. Document detection limitations. Redaction does not revoke exposed credentials; advise rotation when relevant.

## Development practices

- Work in small, verifiable milestones. Before each milestone, explain its purpose and expected file scope.
- Do not generate the entire application in one step. Do not install unnecessary dependencies or silently change the agreed architecture.
- Use modern JavaScript, ES modules, async/await, small reusable functions, and JSDoc for important contracts.
- Keep error handling explicit and beginner-friendly. Add tests for important business logic and run relevant tests/checks after implementation.
- Do not create placeholder implementations and describe them as completed features. Clearly label screens or capabilities that are not implemented yet.
- Preserve working functionality. Ask before major architectural changes.

## Ten-milestone roadmap

1. Complete project foundation: frontend/backend setup, environment configuration, database connection handling, baseline middleware, dashboard shell, health/connectivity, and test infrastructure.
2. MongoDB models and policy management.
3. Detection Engine and its first documented detectors.
4. Policy Engine and deterministic rule precedence.
5. Sanitization Engine and shared security flow.
6. AI Gateway enforcement with the Mock Provider.
7. In-memory provider-key session lifecycle and one real provider adapter.
8. Secure audit events and operational review.
9. Policy Simulation and Automated Security Test Bench using shared security logic.
10. Frontend integration, end-to-end/security review, documentation, and deployment preparation.
