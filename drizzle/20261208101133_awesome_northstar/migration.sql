CREATE TABLE `team_bye` (
	`id` text PRIMARY KEY,
	`season_id` text NOT NULL,
	`league_id` text NOT NULL,
	`league_day_id` text NOT NULL,
	`team_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_team_bye_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_team_bye_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_team_bye_league_day_id_league_day_id_fk` FOREIGN KEY (`league_day_id`) REFERENCES `league_day`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_team_bye_team_id_team_id_fk` FOREIGN KEY (`team_id`) REFERENCES `team`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `team_match` (
	`id` text PRIMARY KEY,
	`season_id` text NOT NULL,
	`league_id` text NOT NULL,
	`league_day_id` text NOT NULL,
	`team_a_id` text NOT NULL,
	`team_b_id` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_team_match_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_team_match_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_team_match_league_day_id_league_day_id_fk` FOREIGN KEY (`league_day_id`) REFERENCES `league_day`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_team_match_team_a_id_team_id_fk` FOREIGN KEY (`team_a_id`) REFERENCES `team`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_team_match_team_b_id_team_id_fk` FOREIGN KEY (`team_b_id`) REFERENCES `team`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `team_bye_seasonId_idx` ON `team_bye` (`season_id`);--> statement-breakpoint
CREATE INDEX `team_bye_leagueDayId_idx` ON `team_bye` (`league_day_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `team_bye_day_team_idx` ON `team_bye` (`league_day_id`,`team_id`);--> statement-breakpoint
CREATE INDEX `team_match_seasonId_idx` ON `team_match` (`season_id`);--> statement-breakpoint
CREATE INDEX `team_match_leagueDayId_idx` ON `team_match` (`league_day_id`);--> statement-breakpoint
CREATE INDEX `team_match_teamAId_idx` ON `team_match` (`team_a_id`);--> statement-breakpoint
CREATE INDEX `team_match_teamBId_idx` ON `team_match` (`team_b_id`);