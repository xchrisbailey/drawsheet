import {
  league,
  leagueDay,
  leagueInvite,
  leagueOrganizer,
  player,
  season,
  seasonPoolMember,
  seasonSubMember,
  team,
  teamMember,
} from "./app-schema.ts";
import { account, session, user, verification } from "./auth-schema.ts";

export {
  league,
  leagueDay,
  leagueInvite,
  leagueOrganizer,
  player,
  season,
  seasonPoolMember,
  seasonSubMember,
  team,
  teamMember,
  type CourtSlot,
  type LeagueDayStatus,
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
  season,
  leagueDay,
  team,
  teamMember,
  seasonPoolMember,
  seasonSubMember,
};
