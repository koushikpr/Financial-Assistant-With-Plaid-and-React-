# Security Requirements

## Non-negotiable
- No bank passwords stored.
- No plaintext API secrets in source code.
- Secrets come from environment variables/secret management.
- Authentication required for private financial data.
- Authorization checked server-side.
- TLS for production network traffic.
- Sensitive actions recorded in audit logs.
- Validate all imported transaction files.
- Protect against SQL injection, XSS, CSRF where applicable, SSRF, and insecure direct object references.
- Rate-limit authentication and AI endpoints.
- Do not log credentials, access tokens, full account numbers, or unnecessary financial details.

## Bank integrations
Use an established aggregation provider and its official authentication flow. The application should receive scoped tokens/data rather than bank credentials.

## Financial actions
Read-only bank connectivity is the default.
Any future write/transfer capability must:
- clearly show amount and destination
- require explicit confirmation
- provide an audit record
- handle provider errors safely
