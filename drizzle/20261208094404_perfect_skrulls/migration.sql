CREATE TABLE `league` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`discipline` text NOT NULL,
	`format` text NOT NULL,
	`timezone` text NOT NULL,
	`default_venue` text NOT NULL,
	`default_court_slots` text NOT NULL,
	`team_lines_per_match` integer,
	`team_standings_mode` text,
	`default_ask_days_before` integer NOT NULL,
	`default_reminder_days_before` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `league_invite` (
	`id` text PRIMARY KEY,
	`league_id` text NOT NULL,
	`created_by_user_id` text NOT NULL,
	`token_hash` text NOT NULL UNIQUE,
	`expires_at` integer NOT NULL,
	`accepted_at` integer,
	`accepted_by_user_id` text,
	`revoked_at` integer,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_league_invite_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_league_invite_created_by_user_id_user_id_fk` FOREIGN KEY (`created_by_user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_league_invite_accepted_by_user_id_user_id_fk` FOREIGN KEY (`accepted_by_user_id`) REFERENCES `user`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `league_organizer` (
	`league_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `league_organizer_pk` PRIMARY KEY(`league_id`, `user_id`),
	CONSTRAINT `fk_league_organizer_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_league_organizer_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `league_invite_leagueId_idx` ON `league_invite` (`league_id`);--> statement-breakpoint
CREATE INDEX `league_organizer_userId_idx` ON `league_organizer` (`user_id`);