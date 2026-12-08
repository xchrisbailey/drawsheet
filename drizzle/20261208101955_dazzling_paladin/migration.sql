CREATE TABLE `availability` (
	`id` text PRIMARY KEY,
	`league_day_id` text NOT NULL,
	`season_id` text NOT NULL,
	`league_id` text NOT NULL,
	`player_id` text NOT NULL,
	`response` text NOT NULL,
	`responded_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_availability_league_day_id_league_day_id_fk` FOREIGN KEY (`league_day_id`) REFERENCES `league_day`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_availability_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_availability_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_availability_player_id_player_id_fk` FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `notification_delivery` (
	`id` text PRIMARY KEY,
	`league_id` text NOT NULL,
	`season_id` text,
	`league_day_id` text,
	`player_id` text NOT NULL,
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
	CONSTRAINT `fk_notification_delivery_player_id_player_id_fk` FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `league_day` ADD `ask_sent_at` integer;--> statement-breakpoint
ALTER TABLE `league_day` ADD `reminder_sent_at` integer;--> statement-breakpoint
ALTER TABLE `league_day` ADD `auto_ask_dispatched_at` integer;--> statement-breakpoint
ALTER TABLE `league_day` ADD `auto_reminder_dispatched_at` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `availability_league_day_player_idx` ON `availability` (`league_day_id`,`player_id`);--> statement-breakpoint
CREATE INDEX `availability_seasonId_idx` ON `availability` (`season_id`);--> statement-breakpoint
CREATE INDEX `availability_playerId_idx` ON `availability` (`player_id`);--> statement-breakpoint
CREATE INDEX `notification_delivery_leagueDayId_idx` ON `notification_delivery` (`league_day_id`);--> statement-breakpoint
CREATE INDEX `notification_delivery_playerId_idx` ON `notification_delivery` (`player_id`);--> statement-breakpoint
CREATE INDEX `notification_delivery_leagueId_idx` ON `notification_delivery` (`league_id`);