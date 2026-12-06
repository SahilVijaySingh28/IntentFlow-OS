# Intent Interpretation

## API

- `POST /api/intents/interpret` — requires `intents:execute`; interprets an objective without executing business mutations.
- `GET /api/intents/capabilities` — requires `intents:execute`; returns sanitized registered action metadata.

## Interpretation Pipeline

1. Validate objective length and sanitized application context.
2. Run the deterministic local parser.
3. Validate and semantically check supported goals.
4. Resolve symbolic references such as selected products, selected orders and this product.
5. If local interpretation is incomplete and Gemini is enabled, perform one bounded provider call.
6. Validate provider JSON locally and repeat semantic/permission checks.

## Local Parser

The parser recognizes supported order, inventory, product, sales, report and navigation instructions. It distinguishes `last week` as a previous calendar week from `last 7 days`. Ambiguous stock and product references produce clarification. Unsupported and prompt-injection instructions are never converted into executable operations.

## Gemini Configuration

Gemini is optional. The backend defaults to disabled mode and uses `gemini-3.5-flash-lite` unless `GEMINI_MODEL` is configured. Supported settings:

- `GEMINI_ENABLED=false`
- `GEMINI_API_KEY=`
- `GEMINI_MODEL=gemini-3.5-flash-lite`
- `GEMINI_TIMEOUT_MS=10000`
- `GEMINI_MAX_OUTPUT_TOKENS=1024`

The key remains backend-only and is not logged or returned. Provider calls use structured JSON output and no tools or grounding.

## Fallback Behavior

Gemini 429, timeout, invalid JSON, provider failure or missing configuration falls back to local interpretation or clarification. Provider calls are not retried automatically. Interpretation never changes MongoDB business records.

## Context and Permissions

Context accepts only implemented routes, object identifiers, bounded selections and simple filter values. It cannot supply roles or permissions. Authenticated role permissions come from the verified backend user. Sensitive mutations remain marked for explicit confirmation.
