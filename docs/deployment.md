# Deployment

Hosting files are ready for the existing GitHub repository, Vercel frontend, Render backend, and Atlas database. The repository needs an authorized push and the hosting accounts need authenticated access. At the local checkpoint there are no verified public app or API URLs.

Vercel Hobby is for personal, non-commercial use. Render Free is suitable for demonstration workloads and has monthly limits and cold starts. Atlas Free is the tier previously called M0. The existing Gemini integration is optional and can stay disabled. Confirm account eligibility and configured quotas in the respective dashboards. [Vercel Hobby terms](https://vercel.com/legal/terms) · [Render Free](https://render.com/docs/free) · [Atlas Free limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) · [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)

## Publish the prepared release

1. Authorize publishing the final checkpoint to the existing GitHub repository and push the reviewed commit. Keep the repository’s current visibility.
2. Create a Vercel project on the eligible Hobby account and note its production domain from Project Settings. Use the existing repository and set **Root Directory** to `client`. Set Node.js to **22.x**. The tracked [Vercel settings](../client/vercel.json) use `npm ci`, `npm run build`, `dist`, and the SPA rewrite. Complete the frontend build after the API URL is available. [Vercel Vite setup](https://vercel.com/docs/frameworks/frontend/vite) · [Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
3. Use [render.yaml](../render.yaml) with **New Blueprint** or create a **Free Web Service** with the same settings. Set root directory to `server`, build command to `npm ci --omit=dev`, start command to `npm start`, runtimes to Node.js **22.x**, and health path to `/api/health`. Enter the assigned Vercel HTTPS origin as `CLIENT_URL`. Supply the MongoDB URI through Render’s private environment settings and leave the process port to Render. [Render web services](https://render.com/docs/web-services) · [Blueprint reference](https://render.com/docs/blueprint-spec)
4. In Render, open **Connect → Outbound** for that service. Add only the listed regional CIDRs and required administrator addresses to the Atlas IP access list. Use a database user limited to the synthetic demo database and leave TLS enabled. Regional ranges can be shared across projects. Check any wider access proposal with the owner before applying it. [Render outbound IP addresses](https://render.com/docs/outbound-ip-addresses) · [Atlas connection access](https://www.mongodb.com/docs/atlas/troubleshoot-connection/)
5. Copy the actual Render HTTPS URL and add the `/api` suffix once. Set that value as `VITE_API_URL` on Vercel and build from the approved commit. An absent, non-HTTPS, or malformed API URL fails the Vercel build. Keep `VITE_ALLOW_PUBLIC_REGISTRATION=false`. Use the exact final Vercel HTTPS origin in Render if the domain changes.
6. Supply manager and employee credentials through the authorized private submission channel. Use the administrator only when eligibility/cancellation must be shown. Confirm the users exist on the selected database. For a new demo database, consult [account provisioning](authentication-and-authorization.md) and run the guarded seed command separately after obtaining authorization.

## Environment settings

The public build receives only `VITE_API_URL` and the optional registration display flag. Server credentials belong in Render private settings or the local ignored `server/.env`.

| Server variables | Production setting |
| --- | --- |
| `NODE_ENV`, `PORT` | `production` and the Render-provided port |
| `CLIENT_URL` | Exact Vercel HTTPS origin without a path |
| `MONGODB_URI`, `MONGODB_DB_NAME` | Private Atlas connection URI and `intentflow_os` or the approved demo database |
| `JWT_SECRET` | Private generated secret of at least 32 bytes |
| `JWT_EXPIRES_IN`, `JWT_ISSUER`, `JWT_AUDIENCE` | Defaults `2h`, `intentflow-os`, `intentflow-os-api` |
| `BCRYPT_ROUNDS` | Default `12` |
| `DB_SERVER_SELECTION_TIMEOUT_MS`, `DB_MAX_POOL_SIZE`, `DB_MIN_POOL_SIZE`, `SHUTDOWN_TIMEOUT_MS` | Defaults `10000`, `10`, `0`, `10000` |
| `ALLOW_PUBLIC_REGISTRATION`, `SEED_DEMO_USERS`, `ALLOW_PRODUCTION_SEED` | `false` at application runtime |
| `SEED_ADMIN_PASSWORD`, `SEED_MANAGER_PASSWORD`, `SEED_EMPLOYEE_PASSWORD` | Set privately only for explicitly authorized demo account provisioning |
| `AUTH_RATE_LIMIT_WINDOW_MS`, `AUTH_LOGIN_RATE_LIMIT_MAX`, `AUTH_REGISTER_RATE_LIMIT_MAX` | Defaults `900000`, `15`, `5` |
| `TRUST_PROXY_HOPS` | Default `0`. Numeric `0`–`3` only after verifying the ingress chain on the actual service |
| `GEMINI_ENABLED`, `GEMINI_API_KEY` | Blueprint defaults to `false`. To enable, enter the approved private key in Render and select `true` |
| `GEMINI_MODEL`, `GEMINI_TIMEOUT_MS`, `GEMINI_MAX_OUTPUT_TOKENS` | Model `gemini-3.5-flash-lite` with defaults `10000` and `1024` for timeout and output limit |

Keep the default socket-address rate limits until the final Render/Cloudflare path is verified. They can share a proxy bucket. Render documents forwarded headers, and Express warns that blanket trust or a hop count across unequal paths can expose spoofable client addresses. Confirm the expected proxy path and test the rate-limit key before changing the bounded setting. [Render edge forwarding](https://render.com/articles/how-render-handles-ddos-attacks) · [Express proxy configuration](https://expressjs.com/en/guide/behind-proxies/)

## Hosted smoke tests

- Open both assigned HTTPS URLs. The API should bind to the platform port and start after MongoDB connects. `/api/health` checks liveness. Verify `/api/ready` separately for an actual database ping. The hosting health probe uses liveness so an external database interruption can use the driver’s reconnection behavior. [Render health checks](https://render.com/docs/health-checks)
- Send a preflight from the exact Vercel origin and check the allowed origin and headers. A different origin should receive no allow-origin header.
- Sign in as the manager, reload, then open `/dashboard`, `/orders`, `/inventory`, `/reports`, `/workflows`, `/action-history`, and `/profile` directly. Test browser back and forward. Run the main demo workflows and verify their persisted browser events. Repeat the employee denial and one clarification. Verify live Gemini if enabled.
- Validate a post-idle visit separately. Render returns to service on the next request after roughly 15 idle minutes, and startup can take about a minute. A network error or timeout preserves the stored session. Use **Retry session** or refresh once the backend is ready. For pending mutations, check Workflows before submitting again. [Render cold starts and quotas](https://render.com/docs/free)

## Local production-build preview

Use `VITE_API_URL=/api` for a local preview. Vite’s preview proxy forwards `/api` to the local server on port 5000. The hosted build uses the explicit HTTPS URL and Vercel’s static routing. Start the API separately, then use `npm run build` and `npm run preview` in `client`. This preview verifies the built bundle and SPA routes locally. Hosted smoke tests verify TLS, cloud routing, Atlas network access, and cold-start behavior.
