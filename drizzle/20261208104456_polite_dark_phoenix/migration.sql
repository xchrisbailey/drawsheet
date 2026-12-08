CREATE TABLE `sub_invite` (
	`id` text PRIMARY KEY,
	`league_id` text NOT NULL,
	`season_id` text NOT NULL,
	`league_day_id` text NOT NULL,
	`match_id` text NOT NULL,
	`match_slot_id` text NOT NULL,
	`candidate_player_id` text NOT NULL,
	`invited_by_user_id` text NOT NULL,
	`token_hash` text NOT NULL UNIQUE,
	`status` text DEFAULT 'pending' NOT NULL,
	`cancel_reason` text,
	`notify_match_players_on_accept` integer DEFAULT false NOT NULL,
	`responded_at` integer,
	`cancelled_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_sub_invite_league_id_league_id_fk` FOREIGN KEY (`league_id`) REFERENCES `league`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_sub_invite_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_sub_invite_league_day_id_league_day_id_fk` FOREIGN KEY (`league_day_id`) REFERENCES `league_day`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_sub_invite_match_id_match_id_fk` FOREIGN KEY (`match_id`) REFERENCES `match`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_sub_invite_match_slot_id_match_slot_id_fk` FOREIGN KEY (`match_slot_id`) REFERENCES `match_slot`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_sub_invite_candidate_player_id_player_id_fk` FOREIGN KEY (`candidate_player_id`) REFERENCES `player`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_sub_invite_invited_by_user_id_user_id_fk` FOREIGN KEY (`invited_by_user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `player` ADD `is_guest` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `sub_invite_leagueDayId_idx` ON `sub_invite` (`league_day_id`);--> statement-breakpoint
CREATE INDEX `sub_invite_matchSlotId_idx` ON `sub_invite` (`match_slot_id`);--> statement-breakpoint
CREATE INDEX `sub_invite_candidatePlayerId_idx` ON `sub_invite` (`candidate_player_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `sub_invite_slot_pending_idx` ON `sub_invite` (`match_slot_id`) WHERE "sub_invite"."status" = 'pending';