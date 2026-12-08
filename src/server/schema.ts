import { league, leagueInvite, leagueOrganizer, player } from "./app-schema.ts";
import { account, session, user, verification } from "./auth-schema.ts";

export {
  league,
  leagueInvite,
  leagueOrganizer,
  player,
  type CourtSlot,
  type LeagueDiscipline,
  type LeagueFormat,
  type PlayerNotificationChannel,
  type TeamStandingsMode,
} from "./app-schema.ts";
export { account, session, user, verification } from "./auth-schema.ts";

export const schema = {
  user,
  session,
  account,
  verification,
  league,
  leagueOrganizer,
  leagueInvite,
  player,
};
