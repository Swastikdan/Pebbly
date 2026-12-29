CREATE TABLE `flux_playback_progress` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`tmdb_id` integer NOT NULL,
	`media_type` text NOT NULL,
	`season` integer,
	`episode` integer,
	`position` real DEFAULT 0 NOT NULL,
	`duration` real DEFAULT 0 NOT NULL,
	`played` integer DEFAULT 0 NOT NULL,
	`title` text,
	`image` text,
	`release_date` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "flux_playback_progress_position_ck" CHECK("flux_playback_progress"."position" >= 0),
	CONSTRAINT "flux_playback_progress_duration_ck" CHECK("flux_playback_progress"."duration" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `flux_playback_progress_user_media_uq` ON `flux_playback_progress` (`user_id`,`tmdb_id`,`media_type`);--> statement-breakpoint
CREATE INDEX `flux_playback_progress_user_updated_idx` ON `flux_playback_progress` (`user_id`,`updated_at`);
