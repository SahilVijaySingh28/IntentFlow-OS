# IntentFlow OS Frontend Architecture

## Component Architecture

The frontend uses a focused React SPA structure:

- `components/common`: shared controls and loading/status surfaces.
- `components/layout`: authenticated application shell.
- `components/intent`: future intent command palette.
- `pages`: login, profile and development-stage modules.
- `routes`: public, protected and permission route guards.
- `services`: centralized Axios and authentication APIs.
- `stores`: separate Zustand authentication and interface state.
- `utils`: permission and session helpers.

## Route Hierarchy

Public routes:

- `/login`
- `/register`, available only when `VITE_ALLOW_PUBLIC_REGISTRATION=true`

Protected routes:

- `/dashboard`
- `/orders`
- `/inventory`
- `/customers`
- `/reports`
- `/workflows`
- `/action-history`
- `/profile`
- `/403`

The root route redirects according to authentication state. Restricted routes use backend-returned permissions and then provide a `/403` page if access is denied.

## Authentication Flow

```mermaid
sequenceDiagram
  participant User
  participant React
  participant AuthStore
  participant Axios
  participant API

  User->>React: Submit login form
  React->>AuthStore: login(credentials)
  AuthStore->>Axios: POST /auth/login
  Axios->>API: Credentials
  API-->>Axios: Access token and user permissions
  Axios-->>AuthStore: Login response
  AuthStore->>AuthStore: Store token in sessionStorage
  AuthStore-->>React: Authenticated state

  React->>AuthStore: Reload application
  AuthStore->>Axios: GET /auth/me
  Axios->>API: Bearer access token
  API-->>Axios: Current user and permissions
  Axios-->>AuthStore: Restored session
```

## Session Handling

Tokens are kept in sessionStorage for hackathon prototype session restoration. This survives page refresh but remains readable to JavaScript. It is not equivalent to HttpOnly cookie security.

Invalid protected HTTP 401 responses clear the protected session through an application event. Login HTTP 401 responses do not clear an unrelated authenticated session. HTTP 403 and 503 responses do not trigger logout.

## Permissions

Frontend permission utilities consume explicit permission strings from `/api/auth/me`. They control navigation and route guards but never replace backend authorization.

## Intent Palette

The command palette is available only with `intents:execute`. It supports Ctrl/Cmd+K and Escape but submission is disabled because intent execution is not implemented.

## Known Limitations

- No business dashboards or analytics.
- No business REST APIs or CRUD interfaces.
- No backend intent execution.
- No refresh-token rotation.
- No server-side JWT revocation.
- No persistent notification center.
