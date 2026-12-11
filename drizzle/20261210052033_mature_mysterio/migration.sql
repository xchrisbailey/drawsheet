ALTER TABLE `season` ADD `fee_kind` text;--> statement-breakpoint
ALTER TABLE `season` ADD `fee_amount_cents` integer;--> statement-breakpoint
ALTER TABLE `season` ADD `fee_sub_per_play_cents` integer;--> statement-breakpoint
ALTER TABLE `season` ADD `fee_payment_note` text;