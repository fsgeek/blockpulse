# BlockPulse — Bitcoin Block Explorer Dashboard

A live demo app for CPSC 436C Week 11. Built in class by handing this spec to Claude.

## What it does

A dashboard that shows recent Bitcoin blocks in near-real-time, with drill-down into individual blocks and an operational status page.

## Architecture

```
Frontend (React) --> Backend (Express) --> Postgres
                                      --> Redis + BullMQ Worker --> blockchain.info API
```

Four containers via docker-compose:
- **app**: Express backend serving both the API and the React frontend (built static)
- **db**: Postgres 16 for block and transaction storage
- **redis**: Redis 7 for the job queue
- **worker**: Node process polling blockchain.info and storing blocks

## Data source

blockchain.info public API (no auth required):
- `GET https://blockchain.info/latestblock` — returns `{ hash, time, block_index, height, txIndexes }`
- `GET https://blockchain.info/block-height/{height}?format=json` — returns full block with transactions

Rate limit: be polite. Poll every 30-60 seconds. Cache aggressively.

## Backend API endpoints

### Blocks
- `GET /api/blocks` — list stored blocks (most recent first, limit 20)
- `GET /api/blocks/:height` — single block details
- `GET /api/blocks/:height/transactions` — transactions for a block (paginated)

### Status
- `GET /status` — operational health:
  ```json
  {
    "status": "healthy|degraded|unhealthy",
    "uptime_seconds": 154,
    "database": "connected|disconnected",
    "redis": "connected|disconnected",
    "blockchain_api": {
      "status": "healthy|degraded|down",
      "last_success": "2026-03-24T14:32:07Z",
      "last_error": null,
      "consecutive_failures": 0
    },
    "last_block_height": 941910,
    "blocks_stored": 10,
    "queue_depth": 0
  }
  ```

## Database schema

```sql
CREATE TABLE blocks (
  height      INTEGER PRIMARY KEY,
  hash        VARCHAR(64) NOT NULL UNIQUE,
  time        TIMESTAMPTZ NOT NULL,
  n_tx        INTEGER NOT NULL,
  size        INTEGER NOT NULL,
  weight      INTEGER NOT NULL,
  fee         BIGINT NOT NULL,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE transactions (
  tx_hash     VARCHAR(64) PRIMARY KEY,
  block_height INTEGER NOT NULL REFERENCES blocks(height),
  size        INTEGER,
  fee         BIGINT,
  inputs      INTEGER,
  outputs     INTEGER
);

CREATE INDEX idx_transactions_block ON transactions(block_height);
```

## Worker behavior

- Polls `blockchain.info/latestblock` every 30 seconds
- If a new block height is found, fetches full block via `/block-height/{height}?format=json`
- Stores block metadata and first 50 transactions (don't store all — there can be thousands)
- On startup, seeds the last 5 blocks if the database is empty
- All operations logged as structured JSON

### Error handling and observability

This is critical — the app should demonstrate good observability practices:

- **All log output must be structured JSON** with: timestamp, level, service name, message, and context fields
- **Upstream API failures are visible, not hidden:**
  - Status endpoint shows `blockchain_api.status: "degraded"` with last error and failure count
  - Dashboard shows a visible amber/red indicator when the upstream API is unhealthy
  - Worker logs: `{"ts":"...","level":"warn","service":"worker","msg":"upstream fetch failed","error":"timeout","retry_in":30,"attempt":3}`
- **Graceful degradation:** if the API is down, previously fetched blocks still display normally. The app doesn't crash or show a blank screen.
- **Request logging:** every API request logs method, path, status code, and latency in ms

## Frontend

React (Vite or Create React App — keep it simple).

### Main dashboard (`/`)
- Header: "BlockPulse" with a status indicator dot (green/amber/red based on `/status`)
- Grid of block cards showing:
  - Block height
  - Time (relative, e.g., "2 min ago")
  - Transaction count
  - Total fees (in BTC)
  - Block size
- Cards are clickable — navigate to block detail
- Auto-refreshes every 15 seconds

### Block detail (`/block/:height`)
- Block metadata (hash, time, size, weight, fee, tx count)
- Table of transactions: hash (truncated), fee, inputs, outputs
- Back button to dashboard

### Status page (`/status`)
- Render the JSON from `/status` in a human-readable format
- Color-coded health indicators
- Auto-refreshes every 10 seconds

### Visual style
- Dark theme (dark background, light text)
- Monospace font for hashes and numbers
- Subtle card borders, minimal design
- Status indicator: green dot = healthy, amber = degraded, red = unhealthy

## GitHub Action

```yaml
name: CI
on: push
jobs:
  lint-and-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - run: npm ci
      - run: npm run lint
      - run: npm test
```

Include at least a few basic tests:
- API endpoint returns correct shape
- Status endpoint returns health info
- Block storage and retrieval

## docker-compose.yml

```yaml
services:
  app:
    build: .
    ports:
      - "3000:3000"
    environment:
      DATABASE_URL: postgres://blockpulse:blockpulse@db:5432/blockpulse
      REDIS_URL: redis://redis:6379
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_started

  worker:
    build: .
    command: node src/worker.js
    environment:
      DATABASE_URL: postgres://blockpulse:blockpulse@db:5432/blockpulse
      REDIS_URL: redis://redis:6379
      POLL_INTERVAL_MS: "30000"
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_started

  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: blockpulse
      POSTGRES_PASSWORD: blockpulse
      POSTGRES_DB: blockpulse
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./init.sql:/docker-entrypoint-initdb.d/init.sql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U blockpulse"]
      interval: 5s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine

volumes:
  pgdata:
```

## File structure

```
blockpulse/
├── SPEC.md              (this file)
├── docker-compose.yml
├── Dockerfile
├── .github/
│   └── workflows/
│       └── ci.yml
├── package.json
├── init.sql             (database schema)
├── src/
│   ├── server.js        (Express app)
│   ├── worker.js        (block fetcher + queue processor)
│   ├── db.js            (database connection + queries)
│   ├── logger.js        (structured JSON logger)
│   └── routes/
│       ├── blocks.js
│       └── status.js
└── frontend/
    ├── package.json
    ├── src/
    │   ├── App.jsx
    │   ├── components/
    │   │   ├── BlockCard.jsx
    │   │   ├── BlockDetail.jsx
    │   │   ├── StatusPage.jsx
    │   │   └── StatusDot.jsx
    │   └── index.jsx
    └── index.html
```

## Important notes

- This is a teaching demo, not production software. Keep it simple.
- The blockchain.info API is free but may rate-limit or go down. That's a feature, not a bug — it demonstrates graceful degradation.
- The frontend should look polished enough to impress but doesn't need to be perfect.
- Structured logging is mandatory — this connects to the observability lecture from last week.
- Error states should be visible on the dashboard, not hidden in logs.
