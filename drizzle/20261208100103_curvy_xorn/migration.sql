CREATE TABLE `league_day` (
	`id` text PRIMARY KEY,
	`season_id` text NOT NULL,
	`league_id` text NOT NULL,
	`date` text NOT NULL,
	`venue` text NOT NULL,
	`court_slots` text NOT NULL,
	`status` text DEFAULT 'scheduled' NOT NULL,
	`notes` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_league_day_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_league_day_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `season` (
	`id` text PRIMARY KEY,
	`league_id` text NOT NULL,
	`name` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`share_token` text NOT NULL,
	`share_token_hash` text NOT NULL,
	`rolled_over_from_season_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_season_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `season_pool_member` (
	`season_id` text NOT NULL,
	`player_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `season_pool_member_pk` PRIMARY KEY(`season_id`, `player_id`),
	CONSTRAINT `fk_season_pool_member_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_season_pool_member_player_id_player_id_fk` FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `season_sub_member` (
	`season_id` text NOT NULL,
	`player_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `season_sub_member_pk` PRIMARY KEY(`season_id`, `player_id`),
	CONSTRAINT `fk_season_sub_member_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_season_sub_member_player_id_player_id_fk` FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `team` (
	`id` text PRIMARY KEY,
	`season_id` text NOT NULL,
	`league_id` text NOT NULL,
	`name` text NOT NULL,
	`name_normalized` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_team_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_team_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `team_member` (
	`season_id` text NOT NULL,
	`team_id` text NOT NULL,
	`player_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `team_member_pk` PRIMARY KEY(`season_id`, `player_id`),
	CONSTRAINT `fk_team_member_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_team_member_team_id_team_id_fk` FOREIGN KEY (`team_id`) REFERENCES `team`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_team_member_player_id_player_id_fk` FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `league_day_seasonId_idx` ON `league_day` (`season_id`);--> statement-breakpoint
CREATE INDEX `league_day_leagueId_idx` ON `league_day` (`league_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `league_day_season_date_idx` ON `league_day` (`season_id`,`date`);--> statement-breakpoint
CREATE INDEX `season_leagueId_idx` ON `season` (`league_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `season_share_token_idx` ON `season` (`share_token`);--> statement-breakpoint
CREATE UNIQUE INDEX `season_share_token_hash_idx` ON `season` (`share_token_hash`);--> statement-breakpoint
CREATE INDEX `season_pool_member_playerId_idx` ON `season_pool_member` (`player_id`);--> statement-breakpoint
CREATE INDEX `season_sub_member_playerId_idx` ON `season_sub_member` (`player_id`);--> statement-breakpoint
CREATE INDEX `team_seasonId_idx` ON `team` (`season_id`);--> statement-breakpoint
CREATE INDEX `team_leagueId_idx` ON `team` (`league_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `team_season_name_idx` ON `team` (`season_id`,`name_normalized`);--> statement-breakpoint
CREATE INDEX `team_member_teamId_idx` ON `team_member` (`team_id`);--> statement-breakpoint
CREATE INDEX `team_member_playerId_idx` ON `team_member` (`player_id`);