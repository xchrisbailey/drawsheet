CREATE TABLE `match` (
	`id` text PRIMARY KEY,
	`league_id` text NOT NULL,
	`season_id` text NOT NULL,
	`league_day_id` text NOT NULL,
	`team_match_id` text,
	`line_number` integer,
	`court` text,
	`start_time` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_match_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_league_day_id_league_day_id_fk` FOREIGN KEY (`league_day_id`) REFERENCES `league_day`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_team_match_id_team_match_id_fk` FOREIGN KEY (`team_match_id`) REFERENCES `team_match`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `match_slot` (
	`id` text PRIMARY KEY,
	`match_id` text NOT NULL,
	`league_id` text NOT NULL,
	`season_id` text NOT NULL,
	`league_day_id` text NOT NULL,
	`side` text NOT NULL,
	`position` integer NOT NULL,
	`player_id` text,
	`status` text DEFAULT 'empty' NOT NULL,
	`is_sub` integer DEFAULT false NOT NULL,
	`dropped_out_player_id` text,
	`dropped_out_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_match_slot_match_id_match_id_fk` FOREIGN KEY (`match_id`) REFERENCES `match`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_slot_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_slot_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_slot_league_day_id_league_day_id_fk` FOREIGN KEY (`league_day_id`) REFERENCES `league_day`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_match_slot_player_id_player_id_fk` FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_match_slot_dropped_out_player_id_player_id_fk` FOREIGN KEY (`dropped_out_player_id`) REFERENCES `player`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `pool_bye` (
	`id` text PRIMARY KEY,
	`league_id` text NOT NULL,
	`season_id` text NOT NULL,
	`league_day_id` text NOT NULL,
	`player_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_pool_bye_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_pool_bye_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_pool_bye_league_day_id_league_day_id_fk` FOREIGN KEY (`league_day_id`) REFERENCES `league_day`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_pool_bye_player_id_player_id_fk` FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `league_day` ADD `lineup_status` text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE `league_day` ADD `lineup_published_at` integer;--> statement-breakpoint
ALTER TABLE `league_day` ADD `lineup_updated_at` integer;--> statement-breakpoint
ALTER TABLE `notification_delivery` ADD `organizer_user_id` text REFERENCES user(id) ON DELETE CASCADE;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_notification_delivery` (
	`id` text PRIMARY KEY,
	`league_id` text NOT NULL,
	`season_id` text,
	`league_day_id` text,
	`player_id` text,
	`organizer_user_id` text,
	`notification_type` text NOT NULL,
	`channel` text NOT NULL,
	`recipient` text NOT NULL,
	`status` text NOT NULL,
	`provider_message_id` text,
	`error` text,
	`trigger_source` text DEFAULT 'manual' NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_notification_delivery_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_notification_delivery_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_notification_delivery_league_day_id_league_day_id_fk` FOREIGN KEY (`league_day_id`) REFERENCES `league_day`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_notification_delivery_player_id_player_id_fk` FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_notification_delivery_organizer_user_id_user_id_fk` FOREIGN KEY (`organizer_user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
INSERT INTO `__new_notification_delivery`(`id`, `league_id`, `season_id`, `league_day_id`, `player_id`, `notification_type`, `channel`, `recipient`, `status`, `provider_message_id`, `error`, `trigger_source`, `created_at`) SELECT `id`, `league_id`, `season_id`, `league_day_id`, `player_id`, `notification_type`, `channel`, `recipient`, `status`, `provider_message_id`, `error`, `trigger_source`, `created_at` FROM `notification_delivery`;--> statement-breakpoint
DROP TABLE `notification_delivery`;--> statement-breakpoint
ALTER TABLE `__new_notification_delivery` RENAME TO `notification_delivery`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `notification_delivery_leagueDayId_idx` ON `notification_delivery` (`league_day_id`);--> statement-breakpoint
CREATE INDEX `notification_delivery_playerId_idx` ON `notification_delivery` (`player_id`);--> statement-breakpoint
CREATE INDEX `notification_delivery_organizerUserId_idx` ON `notification_delivery` (`organizer_user_id`);--> statement-breakpoint
CREATE INDEX `notification_delivery_leagueId_idx` ON `notification_delivery` (`league_id`);--> statement-breakpoint
CREATE INDEX `match_leagueDayId_idx` ON `match` (`league_day_id`);--> statement-breakpoint
CREATE INDEX `match_teamMatchId_idx` ON `match` (`team_match_id`);--> statement-breakpoint
CREATE INDEX `match_seasonId_idx` ON `match` (`season_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `match_slot_match_side_pos_idx` ON `match_slot` (`match_id`,`side`,`position`);--> statement-breakpoint
CREATE INDEX `match_slot_leagueDayId_idx` ON `match_slot` (`league_day_id`);--> statement-breakpoint
CREATE INDEX `match_slot_playerId_idx` ON `match_slot` (`player_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `pool_bye_day_player_idx` ON `pool_bye` (`league_day_id`,`player_id`);--> statement-breakpoint
CREATE INDEX `pool_bye_seasonId_idx` ON `pool_bye` (`season_id`);