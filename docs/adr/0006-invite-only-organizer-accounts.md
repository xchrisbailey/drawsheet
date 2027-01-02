# Invite-only Organizer accounts

Extends [ADR 0005](0005-optional-player-accounts.md).

Public sign-up on Drawsheet creates **Player**-only accounts (`isOrganizer = false`, `isPlayer = true`) after the 18+ adult confirmation check. Self-serve Organizer sign-up and self-promotion from a Player account are removed so uninvited users cannot grant themselves `isOrganizer = true`. Existing accounts with `isOrganizer = true` keep their access unchanged.

## Granting Organizer access

An account can receive `isOrganizer = true` through two verified, single-use invite paths:

1. **Platform Organizer invites (`organizer_invite`)**:
   - Minted by an operator via CLI:
     ```bash
     pnpm organizer:invite -- --email director@club.org --expires-days 7 --note "Spring club director"
     ```
     (or `node scripts/create-organizer-invite.ts --help` for all options, including `--base-url`, `--data-dir`, and `--json`).
   - Only a SHA-256 hash of the random token is stored in SQLite, with an expiration timestamp and optional email restriction and internal note.
   - Redeemed at `/invites/organizer-access/<token>`:
     - A signed-in **Player** upgrades atomically inside a SQLite `BEGIN IMMEDIATE` transaction (`isOrganizer = true`, keeping `isPlayer = true`).
     - A signed-out user can sign in to an existing account or create a new Organizer-only account (`isOrganizer = true`, `isPlayer = false`), leaving the Player profile opt-in with 18+ confirmation per ADR 0005.
     - Single-use consumption, expiration, and case-insensitive email restriction are enforced atomically; concurrent redemptions yield at most one winner and roll back any losing sign-up row.

2. **League co-organizer invites (`league_invite`)**:
   - Existing **Organizers** of a **League** can continue generating single-use, 7-day co-organizer links (`/invites/organizer/<token>`).
   - Accepting a valid co-organizer link atomically consumes the invite, adds the account to `league_organizer`, and grants `isOrganizer = true`—both when an existing signed-in **Player** accepts it and when a new user creates an account directly on the invite page (`isOrganizer = true`, `isPlayer = false`).