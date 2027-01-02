CREATE TABLE `organizer_invite` (
	`id` text PRIMARY KEY,
	`token_hash` text NOT NULL UNIQUE,
	`email` text,
	`note` text,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`used_by_user_id` text,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_organizer_invite_used_by_user_id_user_id_fk` FOREIGN KEY (`used_by_user_id`) REFERENCES `user`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE INDEX `organizer_invite_usedByUserId_idx` ON `organizer_invite` (`used_by_user_id`);--> statement-breakpoint
CREATE INDEX `organizer_invite_email_idx` ON `organizer_invite` (`email`);