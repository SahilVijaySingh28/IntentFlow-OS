# IntentFlow OS

IntentFlow OS is an intent-based web navigation system that converts natural-language objectives into secure, verifiable application workflows. The project demonstrates the WebIntentOS problem statement for the Spectov Hackathon 2026.

- Hackathon: Spectov Hackathon 2026
- Track: Web Development
- Problem statement ID: SNH-WD-05
- Tagline: Think it. Say it. Execute it.

## Technology stack

- React, Vite, Tailwind CSS, React Router, Zustand
- Express, MongoDB/Mongoose, JWT, Zod, Socket.IO
- Vitest and Supertest
- Google GenAI SDK for later intent interpretation integration

## Current development status

Step 3 database configuration is implemented. The backend has centralized configuration, Mongoose connection lifecycle management, health/readiness endpoints, and graceful shutdown. MongoDB Atlas credentials remain to be configured locally.

Authentication, business models, sample data, Gemini integration and workflow execution are not implemented yet.

## Prerequisites

- Node.js 20 or 22 LTS
- npm 10 or newer
- Git
- A MongoDB Atlas M0 cluster for live verification

## Install dependencies

```powershell
cd client
npm install

cd ../server
npm install
```

## MongoDB Atlas setup

1. Create or sign in to a MongoDB Atlas account.
2. Create a project named `IntentFlow OS`.
3. Create an M0 Free Tier cluster.
4. Create a dedicated database user with access limited to the `intentflow_os` database when supported by your setup.
5. Add only trusted development IP addresses to Network Access.
6. Copy the MongoDB driver connection string.
7. URL-encode reserved characters in the database username or password.
8. Set `MONGODB_URI` in `server/.env`.

Example format, with placeholders only:

```text
mongodb+srv://<database-user>:<url-encoded-password>@<cluster-host>/intentflow_os
```

Do not paste credentials into chat or commit `server/.env`. The database may not appear in Atlas until a later step creates its first collection or document.

## Environment configuration

Copy `.env.example` files only if local environment files do not exist. Actual `.env` files are ignored by Git.

Server variables:

- `PORT=5000`
- `NODE_ENV=development`
- `CLIENT_URL=http://localhost:5173`
- `MONGODB_URI=`
- `MONGODB_DB_NAME=intentflow_os`
- `DB_SERVER_SELECTION_TIMEOUT_MS=10000`
- `DB_MAX_POOL_SIZE=10`
- `DB_MIN_POOL_SIZE=0`
- `SHUTDOWN_TIMEOUT_MS=10000`
- `JWT_SECRET=`
- `GEMINI_API_KEY=`

Client variables:

- `VITE_API_URL=http://localhost:5000/api`
- `VITE_SOCKET_URL=http://localhost:5000`

Never place credentials or secrets in `VITE_*` variables.

## Start frontend

```powershell
cd client
npm run dev
```

Open http://localhost:5173.

## Start backend

Configure `MONGODB_URI`, then start the API:

```powershell
cd server
npm run dev
```

The API waits for its initial MongoDB connection before listening for HTTP requests.

## Verify MongoDB independently

```powershell
cd server
npm run db:check
```

This command connects to the configured database, performs a lightweight ping, reports the configured database name, and disconnects safely.

## API endpoints

- `GET /` - API running status
- `GET /api/health` - Express liveness; does not depend on MongoDB
- `GET /api/ready` - Database readiness; returns 503 when MongoDB is unavailable

## Database troubleshooting

- Missing URI: add `MONGODB_URI` to `server/.env`.
- Authentication failure: verify the database username, password, URL encoding and database access.
- Connection timeout: verify the cluster state, Network Access IP list, DNS and internet access.
- Invalid URI: use `mongodb://` or `mongodb+srv://` syntax.
- Frontend database status unknown: the backend may be unreachable.

## Security considerations

- Atlas credentials remain outside Git and the browser bundle.
- Restrict Atlas Network Access to trusted addresses.
- Use a dedicated database user rather than Atlas account credentials.
- Health logs avoid connection strings and credentials.
- Readiness responses do not expose topology or database errors.
