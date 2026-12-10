ALTER TABLE `league` ADD `fee_kind` text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE `league` ADD `fee_amount_cents` integer;--> statement-breakpoint
ALTER TABLE `league` ADD `fee_sub_per_play_cents` integer;--> statement-breakpoint
ALTER TABLE `league` ADD `fee_payment_note` text;