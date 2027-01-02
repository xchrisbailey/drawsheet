# Accountless magic-link access for players in v1

The account restriction was superseded by [ADR 0005](0005-optional-player-accounts.md).

Drawsheet's core job is getting confirmed lineups without chasing players, and forcing casual tennis players to install an app or create an account kills response rates. In v1, only **Organizers** have accounts; **Players** respond to **Availability** asks, view **Lineups** and standings, and submit **Match** scores exclusively through personal, unguessable magic links sent via SMS or email.

## Considered Options

- **Required player accounts:** Enables unified cross-league dashboards and native push notifications, but adds signup/password friction directly in front of the one-tap availability flow.
- **Optional player accounts in v1:** Doubles auth and permissions paths (linked vs. unlinked player records, claiming magic links) before the core organizer workflow is validated.

## Consequences

- Every player-facing route authenticates via a scoped, revocable capability token rather than a user session.
- Optional player accounts remain a clean v2 addition by linking an authenticated user to existing league **Player** records later.
