# Event Manager

Application to manage events in VATGER.
It provides controller signups, roster planning, and tools to organize ATC staffing for events.

## Running locally

1. `npm install`
2. Copy `.env.example` to `.env` and fill in the values you need.
3. Set up a database: MySQL/MariaDB, or SQLite for local work
   ([docs/SQLITE_TEST_DATABASE.md](docs/SQLITE_TEST_DATABASE.md)).
4. `npm run dev`

Tests: `npm test`

## Public APIs

All responses are JSON.

### API v1 (`/api/v1`)

Read access to events and rosters for integrations such as ATCISS or bots.
Requires a session or an API token in the header
(`Authorization: Bearer emk_…`). Tokens are issued by main admins under
*Admin → System Einstellungen → API-Tokens*. Limit: 120 requests per minute.

| Endpoint | Description |
|---|---|
| `GET /api/v1/firs/{code}/events` | Events of a FIR, optional `from` / `to` (ISO 8601) |
| `GET /api/v1/events/{id}/roster` | Published roster of an event |

Details, response examples and error codes: [docs/API.md](docs/API.md).

### Open endpoints (no authentication)

| Endpoint | Description |
|---|---|
| `GET /api/public/events` | All published (non-draft) events |
| `GET /api/public/weeklys` | Upcoming weekly occurrences, optional `from` / `to` (`YYYY-MM-DD`, default: next 3 months) |
| `GET /api/public/weeklys/configs` | All active weekly configurations |
| `GET /api/public/atciss/rosters` | Rosters to show in ATCISS right now (event within ±1 h), optional `fir` |

### GDPR (VATGER homepage)

`GET` / `DELETE /api/gdpr-removal/{cid}` with `Authorization: Token <ADMIN_API_TOKEN>`.
See [docs/GDPR.md](docs/GDPR.md).

## External data

- **VATGER Login-Monitor** ([vatger/login-monitor](https://github.com/vatger/login-monitor)):
  roster, S1 theory roster, Moodle course status and AFIS endorsement for the
  eligibility check. Configure `LOGIN_MONITOR_API_URL` and `LOGIN_MONITOR_API_TOKEN`.
  Without them, or while the login monitor is down, nobody is blocked for these
  reasons and AFIS is shown as "nicht verifiziert".
- **VATGER training system**: endorsements, solos and familiarisations (`TRAINING_API_*`).
- **VATGER-Nav datahub**: stations and their requirements.

## Contact

|         Name         | Responsible for |                     Contact                     |
| :------------------: | :-------------: | :---------------------------------------------: |
| Yannik S. - 1649341 |    *     | events@vatger.de |
