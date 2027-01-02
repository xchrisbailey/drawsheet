CREATE INDEX `application_userId_idx` ON `application` (`user_id`);--> statement-breakpoint
CREATE INDEX `player_link_leagueId_idx` ON `player_link` (`league_id`);--> statement-breakpoint
CREATE INDEX `recruitment_invite_seasonId_idx` ON `recruitment_invite` (`season_id`);--> statement-breakpoint
CREATE INDEX `sub_enrollment_userId_idx` ON `sub_enrollment` (`user_id`);