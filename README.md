# asphyxia-discordbot

Discord bot that verifies Asphyxia license ownership and manages the Customer role.

## How it works

`/link` takes no arguments. It reads the invoker's Discord ID, asks the API whether that
ID owns a valid license, and on success grants the Customer role
(`1521914283829624932` by default).

Members who already hold the role are turned away up front with an "Already linked"
embed, before any API call — the daily job is what keeps their role honest from there.

- **Lifetime licenses** — role granted, nothing stored. There is nothing to re-check.
- **Expiring licenses** (weekly / monthly / quarterly) — role granted and the user is
  stored in MongoDB (`linked_users`) with their Discord ID, plan, and expiry date.

A cron job (default `0 3 * * *` UTC) selects every stored user whose expiry has arrived,
re-runs the same API check, and removes the Customer role from anyone whose license is no
longer valid. The query deliberately includes *overdue* records too, so a missed run
(deploy, outage) doesn't leave a lapsed customer with the role forever.

If the API is unreachable, the record is left untouched and retried on the next run — an
outage must never cost a paying customer their role.

## API contract

The bot expects one endpoint:

```
GET {API_BASE_URL}/discord/license/{discordId}
Authorization: Bearer {API_TOKEN}
```

Responses:

```json
{ "valid": true, "plan": "lifetime" }
{ "valid": true, "plan": "monthly", "expiresAt": "2026-08-28T00:00:00.000Z" }
{ "valid": false }
```

Lifetime returns no expiry — there is nothing to re-check. `plan === "lifetime"` is the
authoritative signal, and the client also tolerates a `null` or sentinel far-future date.

| Status | Meaning | Bot behaviour |
| --- | --- | --- |
| `200` | Valid license | Grant the role |
| `404` | No valid license (or the owner is banned) | Deny / revoke |
| `401` | Bad or missing bearer token | Treated as an outage — never revokes |
| `503` | `DISCORD_BOT_API_TOKEN` unset on the API | Treated as an outage — never revokes |

Implemented in `asphyxia-api` at `src/routes/discord.ts`: the lookup joins
`account.account_id` (where `provider_id = 'discord'`) to `user`, then to
`license.redeemed_by` filtered to active licenses (`expires_at IS NULL OR expires_at >
now()`), excluding banned owners.

## Setup

```bash
npm install
```

Copy `.env.example` to `.env` and fill it in. Then register the slash command (only needed
after changing the command definition):

```bash
npm run deploy-commands
```

Run it:

```bash
npm run dev
```

Production:

```bash
npm run build && npm start
```

## Bot permissions

- Scopes: `bot`, `applications.commands`
- Permission: **Manage Roles**
- The bot's highest role must sit **above** the Customer role in the guild's role list,
  otherwise Discord rejects both the grant and the revoke.
