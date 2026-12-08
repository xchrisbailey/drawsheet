CREATE TABLE `player` (
	`id` text PRIMARY KEY,
	`league_id` text NOT NULL,
	`name` text NOT NULL,
	`email` text,
	`email_normalized` text,
	`phone` text,
	`phone_normalized` text,
	`preferred_channel` text DEFAULT 'email' NOT NULL,
	`skill_label` text,
	`is_sub_list` integer DEFAULT false NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`sms_opted_out` integer DEFAULT false NOT NULL,
	`email_opted_out` integer DEFAULT false NOT NULL,
	`magic_token` text,
	`magic_token_hash` text,
	`magic_token_issued_at` integer,
	`magic_token_revoked_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_player_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `player_leagueId_idx` ON `player` (`league_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `player_league_email_idx` ON `player` (`league_id`,`email_normalized`);--> statement-breakpoint
CREATE UNIQUE INDEX `player_league_phone_idx` ON `player` (`league_id`,`phone_normalized`);--> statement-breakpoint
CREATE UNIQUE INDEX `player_magic_token_hash_idx` ON `player` (`magic_token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `player_magic_token_idx` ON `player` (`magic_token`);