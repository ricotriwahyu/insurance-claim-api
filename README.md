# Insurance Claim API

[![CI](https://github.com/ricotriwahyu/insurance-claim-api/actions/workflows/ci.yml/badge.svg)](https://github.com/ricotriwahyu/insurance-claim-api/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

A REST API for an insurance company's back office: issuing policies, filing claims,
and moving each claim through a review and payment workflow with a full audit trail.

Built with **Node.js + Express 5**, raw SQL on the built-in `node:sqlite` driver,
**JWT** authentication with role-based access, **Zod** validation, **Swagger** docs
and **Jest + Supertest** integration tests running in GitHub Actions.

---

## Features

- **Authentication & roles**: JWT login with three roles: `customer`, `agent`, `admin`.
- **Policies**: agents issue policies (health, vehicle, property, life, travel) with sum insured, premium and coverage period.
- **Claims**: customers file claims, and the API enforces business rules:
  - the policy must be **active**,
  - the incident date must be **inside the coverage period** and not in the future,
  - the claimed amount cannot exceed the **sum insured**.
- **Claim workflow**: a small state machine that checks both the transition and the role:

  ```
  submitted ──► under_review ──► approved ──► paid
      │               │
      ▼               ▼
  cancelled        rejected
  ```

- **Audit trail**: every status change is recorded with who changed it, when and why.
- **Document upload**: PDF/JPEG/PNG only, size-limited, stored under random file names.
- **Data isolation**: customers only ever see their own policies and claims. Other people's records return `404`, so their IDs can't be probed.
- **Reports**: claim counts by status and product, total paid, approval rate.
- **API docs**: interactive Swagger UI at `/docs`.
- **Production touches**: Helmet, CORS, consistent JSON errors, field-level validation messages, DB transactions, graceful shutdown, Docker image with health check.

## Tech stack

| Layer | Choice |
|---|---|
| Runtime | Node.js 22+ |
| Framework | Express 5 |
| Database | SQLite via built-in `node:sqlite` (raw SQL, no ORM) |
| Auth | JSON Web Token, bcrypt password hashing |
| Validation | Zod |
| Uploads | Multer |
| Docs | OpenAPI 3 + Swagger UI |
| Testing | Jest, Supertest (43 tests) |
| CI/CD | GitHub Actions (Node 22 & 24 matrix + Docker build) |

## Getting started

```bash
git clone https://github.com/ricotriwahyu/insurance-claim-api.git
cd insurance-claim-api
npm install
cp .env.example .env      # then set JWT_SECRET
npm run seed              # demo users, policies and claims
npm run dev
```

- API: http://localhost:3000
- Swagger UI: http://localhost:3000/docs

**Demo accounts** (password `Password123!`):

| Role | Email |
|---|---|
| admin | admin@demo.local |
| agent | agent@demo.local |
| customer | budi@demo.local |
| customer | sari@demo.local |

### With Docker

```bash
docker build -t insurance-claim-api .
docker run -p 3000:3000 -e JWT_SECRET=your-secret insurance-claim-api
```

## API overview

| Method | Endpoint | Who | Description |
|---|---|---|---|
| POST | `/api/auth/register` | public | Register a customer |
| POST | `/api/auth/login` | public | Log in, returns JWT |
| GET | `/api/auth/me` | any | Current user |
| GET | `/api/users` | agent, admin | List users |
| POST | `/api/users` | admin | Create agent/admin |
| GET | `/api/policies` | any | List policies (filter: `status`, `product`) |
| POST | `/api/policies` | agent, admin | Issue a policy |
| GET | `/api/policies/:id` | any | Policy detail |
| PATCH | `/api/policies/:id/status` | admin | Activate / lapse / cancel |
| GET | `/api/claims` | any | List claims (filter: `status`, `policyId`, `from`, `to`) |
| POST | `/api/claims` | any | File a claim |
| GET | `/api/claims/:id` | any | Detail + documents + history + next statuses |
| PATCH | `/api/claims/:id/status` | depends on transition | Move through the workflow |
| POST | `/api/claims/:id/documents` | any | Upload supporting documents |
| GET | `/api/reports/summary` | agent, admin | Dashboard numbers |

All list endpoints support `page` and `limit` and return `{ data, meta }`.

### Example

```bash
# 1. Log in as an agent
TOKEN=$(curl -s -X POST localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"agent@demo.local","password":"Password123!"}' | jq -r .token)

# 2. Approve claim #2 (seeded as under_review)
curl -X PATCH localhost:3000/api/claims/2/status \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"approved","amountApproved":3500000,"note":"Bengkel rekanan"}'
```

Errors share one format:

```json
{
  "error": {
    "message": "Validation failed",
    "details": [{ "field": "incidentDate", "message": "Use the YYYY-MM-DD format" }]
  }
}
```

## Database design

```
users ─┬─< policies ──< claims ─┬─< claim_documents
       │                        └─< claim_status_history
       └──────────────< (claimant / changed_by / uploaded_by)
```

The schema lives in [`src/db/schema.sql`](src/db/schema.sql). It uses `CHECK`
constraints for enums and amounts, foreign keys, and indexes on the columns used for
filtering.

## Project structure

```
src/
├── app.js                 # Express app (middleware, routes, docs)
├── server.js              # HTTP server + graceful shutdown
├── config.js
├── db/                    # schema.sql, connection, transactions, seed
├── middleware/            # auth (JWT + roles), Zod validation, error handler
├── modules/
│   ├── auth/              # register, login, staff accounts
│   ├── policies/
│   ├── claims/            # routes, service, claimWorkflow (state machine)
│   └── reports/
├── utils/
└── docs/openapi.yaml
tests/                     # Jest + Supertest, in-memory DB per test file
```

## Testing

```bash
npm test               # 43 tests
npm run test:coverage
```

Each test file runs against a fresh in-memory database. The tests cover the
business rules: role checks, data isolation between customers, every allowed and
forbidden workflow transition, validation errors and file upload filtering.

API-level and end-to-end tests for this service live in a separate repo:
[insurance-claim-api-tests](https://github.com/ricotriwahyu/insurance-claim-api-tests)
(Postman/Newman + Playwright).

## License

MIT © Rico Tri Wahyu
