CREATE TABLE `flux_link_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`device_code_hash` text NOT NULL,
	`user_code` text NOT NULL,
	`device_name` text,
	`user_id` text,
	`issued_token` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`approved_at` integer,
	`consumed_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `flux_link_codes_device_code_hash_unique` ON `flux_link_codes` (`device_code_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `flux_link_codes_user_code_unique` ON `flux_link_codes` (`user_code`);--> statement-breakpoint
CREATE INDEX `flux_link_codes_expires_idx` ON `flux_link_codes` (`expires_at`);--> statement-breakpoint
CREATE INDEX `flux_link_codes_user_code_idx` ON `flux_link_codes` (`user_code`);
