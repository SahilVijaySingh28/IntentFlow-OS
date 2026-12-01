# Authentication and Authorization

## Architecture

Authentication is implemented in the Express backend through routes, controllers, services, Zod validators, middleware and reusable policy utilities.

- Routes define `/api/auth/register`, `/api/auth/login` and `/api/auth/me`.
- Controllers handle HTTP responses and never authorize operations by role claims.
- Services implement registration and login business logic.
- JWT utilities sign and verify HS256 access tokens.
- Password utilities centralize bcrypt operations.
- Authentication middleware loads the current MongoDB user.
- Authorization middleware applies deny-by-default role permissions.
- Resource policy helpers enforce owned-resource versus cross-user access.

## Login Flow

```mermaid
sequenceDiagram
  participant Client
  participant API
  participant AuthService
  participant MongoDB
  participant JWT

  Client->>API: POST /api/auth/login
  API->>API: Validate email and password
  API->>AuthService: Authenticate normalized email
  AuthService->>MongoDB: Find active user with passwordHash
  MongoDB-->>AuthService: User or no account
  AuthService->>AuthService: Verify password with bcrypt
  AuthService->>MongoDB: Update lastLoginAt
  AuthService->>JWT: Generate signed HS256 token
  JWT-->>AuthService: Access token
  AuthService-->>API: Sanitized user and permissions
  API-->>Client: 200 login response
```

## Authenticated Request Flow

```mermaid
sequenceDiagram
  participant Client
  participant API
  participant AuthMiddleware
  participant MongoDB

  Client->>API: Authorization: Bearer token
  API->>AuthMiddleware: Extract and verify token
  AuthMiddleware->>AuthMiddleware: Verify HS256, issuer, audience and subject
  AuthMiddleware->>MongoDB: Load current user
  MongoDB-->>AuthMiddleware: Current role and active status
  AuthMiddleware-->>API: Trusted auth context
  API->>API: Apply permission or resource policy
```

## Passwords

New passwords require at least 12 characters and no more than 72 UTF-8 bytes. Password text is never trimmed or transformed. BCrypt cost is configurable through `BCRYPT_ROUNDS`.

Hashes are stored in `passwordHash` and excluded from ordinary Mongoose queries and JSON serialization.

## JWT

Access tokens use HS256 and contain:

- `sub`: authenticated user ID
- `iss`: configured issuer
- `aud`: configured audience
- `iat`: issue time
- `exp`: expiration time
- `jti`: unique token ID

Verification requires the signature, issuer, audience, subject and expiration to be valid. Protected requests reload the current user from MongoDB, so role changes and account deactivation take effect without revocation infrastructure.

## Logout

Logout is currently stateless and performed by clearing token state on the frontend. Existing access tokens remain valid until expiry or until the account becomes inactive or the signing secret changes.

## Role Permissions

| Capability | Admin | Manager | Employee |
|---|---|---|---|
| Dashboard | Yes | Yes | Yes |
| Read orders | Yes | Yes | Yes |
| Update orders | Yes | Yes | No |
| Cancel orders | Yes | No | No |
| View inventory | Yes | Yes | Yes |
| Modify inventory | Yes | Yes | No |
| Compare inventory | Yes | Yes | Yes |
| Customer details | Yes | Yes | Limited |
| Sensitive customer fields | Yes | Yes | No |
| Generate reports | Yes | Yes | No |
| Read all reports | Yes | No | No |
| Execute intents | Yes | Yes | Yes |
| Read all workflows | Yes | No | No |
| Cancel all workflows | Yes | No | No |
| Read all audit logs | Yes | No | No |
| Manage users | Yes | No | No |

Unknown roles and permissions are denied.

## Resource Ownership

Resource authorization compares a normalized database owner identifier with the authenticated user ID. It grants cross-user access only if the auth context contains the explicit cross-user permission.

This policy is separate from role permission checks and will support own workflows, reports and audit history in later steps.

## Error Conventions

Authentication errors use stable codes including:

- `VALIDATION_ERROR`
- `AUTHENTICATION_REQUIRED`
- `INVALID_CREDENTIALS`
- `INVALID_TOKEN`
- `TOKEN_EXPIRED`
- `FORBIDDEN`
- `REGISTRATION_DISABLED`
- `EMAIL_ALREADY_EXISTS`
- `RATE_LIMIT_EXCEEDED`
- `DATABASE_UNAVAILABLE`

## Rate Limiting

Login and registration endpoints have configurable express-rate-limit policies. The current in-memory store is suitable for one-instance hackathon deployment but requires a shared store for horizontal scaling.

## Deployment and Future Integration

JWT secrets belong only in backend environment configuration. Future intent execution and business services must reuse the same permission constants and authorization helpers. Middleware alone does not protect direct internal service calls.
