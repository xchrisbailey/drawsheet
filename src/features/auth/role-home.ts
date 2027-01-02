export type AccountRoles = {
  isOrganizer: boolean;
  isPlayer: boolean;
};

export type AccountHomePath = "/" | "/play";

/** Organizers land in their workspace; players without organizer access land on their account home. */
export function homePathForAccount(account: AccountRoles): AccountHomePath {
  return account.isOrganizer ? "/" : "/play";
}
