CREATE TABLE `match_result` (
	`id` text PRIMARY KEY,
	`match_id` text NOT NULL UNIQUE,
	`league_id` text NOT NULL,
	`season_id` text NOT NULL,
	`league_day_id` text NOT NULL,
	`outcome` text NOT NULL,
	`winner_side` text,
	`sets` text NOT NULL,
	`notes` text,
	`is_locked` integer DEFAULT false NOT NULL,
	`locked_by_user_id` text,
	`locked_at` integer,
	`submitted_by_type` text NOT NULL,
	`submitted_by_user_id` text,
	`submitted_by_player_id` text,
	`submitted_by_name` text NOT NULL,
	`submitted_at` integer NOT NULL,
	`updated_by_type` text NOT NULL,
	`updated_by_user_id` text,
	`updated_by_player_id` text,
	`updated_by_name` text NOT NULL,
	`updated_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_match_result_match_id_match_id_fk` FOREIGN KEY (`match_id`) REFERENCES `match`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_result_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_result_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_result_league_day_id_league_day_id_fk` FOREIGN KEY (`league_day_id`) REFERENCES `league_day`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_result_locked_by_user_id_user_id_fk` FOREIGN KEY (`locked_by_user_id`) REFERENCES `user`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_match_result_submitted_by_user_id_user_id_fk` FOREIGN KEY (`submitted_by_user_id`) REFERENCES `user`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_match_result_submitted_by_player_id_player_id_fk` FOREIGN KEY (`submitted_by_player_id`) REFERENCES `player`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_match_result_updated_by_user_id_user_id_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `user`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_match_result_updated_by_player_id_player_id_fk` FOREIGN KEY (`updated_by_player_id`) REFERENCES `player`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `match_result_audit` (
	`id` text PRIMARY KEY,
	`match_id` text NOT NULL,
	`season_id` text NOT NULL,
	`action` text NOT NULL,
	`outcome` text,
	`winner_side` text,
	`sets` text NOT NULL,
	`notes` text,
	`actor_type` text NOT NULL,
	`actor_user_id` text,
	`actor_player_id` text,
	`actor_name` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_match_result_audit_match_id_match_id_fk` FOREIGN KEY (`match_id`) REFERENCES `match`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_result_audit_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_result_audit_actor_user_id_user_id_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_match_result_audit_actor_player_id_player_id_fk` FOREIGN KEY (`actor_player_id`) REFERENCES `player`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE INDEX `match_result_seasonId_idx` ON `match_result` (`season_id`);--> statement-breakpoint
CREATE INDEX `match_result_leagueDayId_idx` ON `match_result` (`league_day_id`);--> statement-breakpoint
CREATE INDEX `match_result_leagueId_idx` ON `match_result` (`league_id`);--> statement-breakpoint
CREATE INDEX `match_result_audit_matchId_idx` ON `match_result_audit` (`match_id`);--> statement-breakpoint
CREATE INDEX `match_result_audit_seasonId_idx` ON `match_result_audit` (`season_id`);