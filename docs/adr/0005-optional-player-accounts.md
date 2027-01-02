# Optional Player accounts and League-specific claims

Supersedes the account restriction in [ADR 0002](0002-accountless-magic-links-for-players.md).

A casual Player can still use a personal magic link for a single League. Players who want to find Leagues or see their history across Leagues can create a Better Auth account and confirm they are adults. Public sign-up creates Player-only accounts; Organizer access is invite-only (see [ADR 0006](0006-invite-only-organizer-accounts.md)). Existing accounts keep Organizer access. An account can hold both roles, and each Organizer action still requires authority over its League.

## Identity and history

A League owns its Player records, roster and results. For an existing record, an Organizer gives the intended Player a private, expiring, single-use claim link. The Player confirms the claim while signed in. A matching name or contact address cannot establish ownership. A new enrollment can create a linked record without copying the account's email or phone into the League.

Leaving a roster preserves linked history. Unlinking removes account access and clears dependent enrollment state while the League retains its records. Personal statistics follow current links and completed results, so corrections and unlinking take effect on the next read.

## Discovery and entry

Profiles and Season listings start private. Players choose whether Organizers can find them and which invitations they want. Search shows self-reported ratings and recruitment details. Pausing invitations leaves a visible profile searchable. Hiding a profile removes it from search. Muting alerts leaves pending invitations and Match offers in the inbox. An unlisted Season can still invite substitutes when its Sub List is open. Closing recruitment closes both paths. Accepting one uses the same roster capacity and approval checks as direct entry. Team entry assigns the smallest active roster. Season Sub List approval is independent of regular membership and the existing League-wide Sub List.