CREATE TABLE `flux_device_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`name` text,
	`created_at` integer NOT NULL,
	`last_used_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `flux_device_tokens_token_hash_unique` ON `flux_device_tokens` (`token_hash`);--> statement-breakpoint
CREATE INDEX `flux_device_tokens_user_idx` ON `flux_device_tokens` (`user_id`,`created_at`);
