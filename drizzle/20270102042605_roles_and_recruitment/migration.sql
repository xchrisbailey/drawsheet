CREATE TABLE `recruitment` (
	`season_id` text PRIMARY KEY,
	`listed` integer DEFAULT false NOT NULL,
	`location` text NOT NULL,
	`schedule` text NOT NULL,
	`level` text NOT NULL,
	`capacity` integer NOT NULL,
	`sub_open` integer DEFAULT false NOT NULL,
	`entry` text DEFAULT 'approval' NOT NULL,
	CONSTRAINT `fk_recruitment_season_id_season_id_fk` FOREIGN KEY (`season_id`) REFERENCES `season`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `user` ADD `is_organizer` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `is_player` integer DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE `user` SET `is_organizer` = true;
