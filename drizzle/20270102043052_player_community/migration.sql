CREATE TABLE `application` (
	`season_id` text NOT NULL,
	`user_id` text NOT NULL,
	`status` text NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `application_pk` PRIMARY KEY(`season_id`, `user_id`),
	CONSTRAINT `fk_application_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_application_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `player_claim` (
	`player_id` text PRIMARY KEY,
	`token_hash` text NOT NULL UNIQUE,
	`expires_at` integer NOT NULL,
	CONSTRAINT `fk_player_claim_player_id_player_id_fk` FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `player_link` (
	`player_id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`league_id` text NOT NULL,
	CONSTRAINT `fk_player_link_player_id_player_id_fk` FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_player_link_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_player_link_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `player_profile` (
	`user_id` text PRIMARY KEY,
	`display_name` text NOT NULL,
	`photo` text,
	`location` text DEFAULT '' NOT NULL,
	`radius` integer,
	`timezone` text DEFAULT 'UTC' NOT NULL,
	`availability` text DEFAULT '' NOT NULL,
	`preferences` text DEFAULT '[]' NOT NULL,
	`ntrp` real,
	`utr` real,
	`regular` integer DEFAULT false NOT NULL,
	`sub` integer DEFAULT false NOT NULL,
	`discoverable` integer DEFAULT false NOT NULL,
	`paused` integer DEFAULT false NOT NULL,
	`unavailable` integer DEFAULT false NOT NULL,
	`notify` integer DEFAULT true NOT NULL,
	CONSTRAINT `fk_player_profile_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recruitment_invite` (
	`id` text PRIMARY KEY,
	`season_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_recruitment_invite_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_recruitment_invite_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `sub_enrollment` (
	`season_id` text NOT NULL,
	`player_id` text NOT NULL,
	`user_id` text NOT NULL,
	`status` text NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `sub_enrollment_pk` PRIMARY KEY(`season_id`, `player_id`),
	CONSTRAINT `fk_sub_enrollment_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_sub_enrollment_player_id_player_id_fk` FOREIGN KEY (`player_id`) REFERENCES `player`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_sub_enrollment_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_link_account_league` ON `player_link` (`user_id`,`league_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `one_pending_invite` ON `recruitment_invite` (`user_id`,`season_id`,`kind`) WHERE "recruitment_invite"."status" = 'pending';