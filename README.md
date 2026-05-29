# MediaStream API

A production-grade **Media Streaming Metadata API** inspired by Netflix, built with **Node.js**, **Express**, and **AWS DynamoDB**. Solves the core engineering challenges of a global streaming platform: content catalog at scale, per-user viewing sessions with TTL-based expiry, continue-watching lists, watchlists, content ratings, and genre/type browsing — all modelled on DynamoDB's single-table design with composite keys and Global Secondary Indexes for O(1) access on every query pattern.

## Problem Statement

Streaming platforms must read content metadata millions of times per hour with single-digit millisecond latency. DynamoDB's partition-key-first architecture delivers consistent sub-10ms reads regardless of table size, with no connection pooling, no schema migrations, and auto-scaling built in. This project demonstrates production DynamoDB design: composite primary keys (`pk + sk`), GSIs for secondary access patterns (by genre, by type), TTL for automatic session expiry, and DocumentClient for clean item-level operations.

## Features

- **Content Catalog** — Create and browse movies, series, documentaries; Genre and Type indexes via GSI
- **Viewing Sessions** — Start/resume per-user sessions; TTL auto-expires sessions after 30 days
- **Watch Progress** — Updates `progressSeconds` in place; `completed` flag set at ≥ 90% through
- **Continue Watching** — Filters in-progress sessions (not completed, >30s watched), enriched with content metadata
- **Watchlist** — Per-user content bookmarks; add, list, remove in O(1)
- **Ratings** — 1–5 star system; existing rating updates `ratingAvg` as a delta, not a recalculate
- **View Count** — Atomic increment on every content fetch via `UpdateExpression`
- **JWT Auth** — Email lookup via separate `EMAIL#` partition key to avoid full-table scans

## Tech Stack

| Layer     | Technology                          |
|-----------|-------------------------------------|
| Runtime   | Node.js 18+                         |
| Framework | Express 4                           |
| Database  | AWS DynamoDB (AWS SDK v3)           |
| Auth      | JWT                                 |
| Logging   | Winston                             |

## Getting Started

```bash
git clone https://github.com/Momahmoses/mediastream-api.git
cd mediastream-api
npm install
cp .env.example .env
# Fill in AWS credentials

# Create DynamoDB tables (or point DYNAMODB_ENDPOINT to local DynamoDB)
npm run migrate

npm run dev
```

For local development, use [DynamoDB Local](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.html):
```bash
docker run -p 8000:8000 amazon/dynamodb-local
# Set DYNAMODB_ENDPOINT=http://localhost:8000 in .env
```

Server starts on `http://localhost:5008`.

## API Reference

### Auth
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/v1/auth/register` | Register |
| POST | `/api/v1/auth/login` | Login |
| GET | `/api/v1/auth/me` | Current user |

### Content
| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/v1/content` | Add content | Auth |
| GET | `/api/v1/content/:id` | Get content + view++ | Public |
| GET | `/api/v1/content/genre/:genre` | Browse by genre (GSI) | Public |
| GET | `/api/v1/content/type/:type` | Browse by type (GSI) | Public |
| POST | `/api/v1/content/:id/rate` | Rate content | Auth |
| GET | `/api/v1/content/watchlist/me` | My watchlist | Auth |
| POST | `/api/v1/content/watchlist/me` | Add to watchlist | Auth |
| DELETE | `/api/v1/content/watchlist/me/:id` | Remove from watchlist | Auth |

### Sessions
| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/v1/sessions` | Start viewing session | Auth |
| PATCH | `/api/v1/sessions/progress` | Update watch progress | Auth |
| GET | `/api/v1/sessions/continue` | Continue watching list | Auth |
| GET | `/api/v1/sessions/history` | Full watch history | Auth |

## DynamoDB Data Model

### Single-table key design

```
Table: mediastream_users
  pk=USER#{id}   sk=PROFILE   → user record
  pk=EMAIL#{em}  sk=PROFILE   → email → userId lookup

Table: mediastream_content
  pk=CONTENT#{id}   sk=METADATA       → content record
  GSI1: gsi1pk=GENRE#{genre}          → browse by genre
  GSI2: gsi2pk=TYPE#{type}            → browse by type

Table: mediastream_sessions
  pk=USER#{id}   sk=SESSION#{contentId}  → watch session (TTL=30d)

Table: mediastream_watchlist
  pk=USER#{id}   sk=CONTENT#{contentId}  → watchlist item

Table: mediastream_ratings
  pk=USER#{id}   sk=CONTENT#{contentId}  → user's rating
```

### Why DynamoDB?
- `GetItem` by pk+sk = O(1) regardless of table size
- GSI queries return results at predictable latency without full scans
- TTL handles session cleanup without cron jobs
- `PAY_PER_REQUEST` billing scales to zero when idle

## Architecture

```
src/
├── config/     # DynamoDBDocumentClient with marshallOptions
├── controllers/ # auth, content, session
├── middleware/  # JWT auth, error handler
├── routes/      # auth, content, session
└── utils/       # Winston logger, response helpers
database/
└── migrate.js  # Creates all tables + GSIs (skips existing)
```

## License

MIT — MOMAH MOSES .C.
