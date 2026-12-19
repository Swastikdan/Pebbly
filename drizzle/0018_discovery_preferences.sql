CREATE TABLE `discovery_preferences` (
  `user_id` text PRIMARY KEY NOT NULL REFERENCES `users`(`id`) ON DELETE CASCADE,
  `enabled` integer DEFAULT 0 NOT NULL,
  `library` integer DEFAULT 0 NOT NULL,
  `revision` integer DEFAULT 0 NOT NULL,
  `choices` text DEFAULT '[]' NOT NULL
);
