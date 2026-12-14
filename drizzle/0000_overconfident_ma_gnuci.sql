CREATE TABLE `connections` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`type` text DEFAULT 's3' NOT NULL,
	`provider` text NOT NULL,
	`region` text NOT NULL,
	`endpoint` text,
	`path_style` integer DEFAULT false NOT NULL,
	`secret_enc` blob NOT NULL,
	`key_hint` text NOT NULL,
	`last_check_at` integer,
	`last_check_ok` integer,
	`last_check_error` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `connections_name_unique` ON `connections` (`name`);--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`mode` text NOT NULL,
	`src_connection_id` integer NOT NULL,
	`src_bucket` text NOT NULL,
	`src_prefix` text DEFAULT '' NOT NULL,
	`dst_connection_id` integer NOT NULL,
	`dst_bucket` text NOT NULL,
	`dst_prefix` text DEFAULT '' NOT NULL,
	`compare` text NOT NULL,
	`include` text NOT NULL,
	`exclude` text NOT NULL,
	`transfers` integer DEFAULT 8 NOT NULL,
	`delete_threshold_pct` real DEFAULT 5 NOT NULL,
	`draft` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`src_connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`dst_connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `jobs_name_unique` ON `jobs` (`name`);--> statement-breakpoint
CREATE TABLE `run_files` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` integer NOT NULL,
	`path` text NOT NULL,
	`op` text,
	`size` integer,
	`result` text NOT NULL,
	`message` text,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `run_files_run_idx` ON `run_files` (`run_id`);--> statement-breakpoint
CREATE TABLE `runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`job_id` text NOT NULL,
	`trigger` text NOT NULL,
	`status` text NOT NULL,
	`status_reason` text,
	`approved_delete` integer,
	`planned_copy` integer,
	`planned_delete` integer,
	`planned_skip` integer,
	`dst_total` integer,
	`copied` integer DEFAULT 0 NOT NULL,
	`deleted` integer DEFAULT 0 NOT NULL,
	`errors` integer DEFAULT 0 NOT NULL,
	`bytes_done` integer DEFAULT 0 NOT NULL,
	`bytes_total` integer DEFAULT 0 NOT NULL,
	`speed_bps` real DEFAULT 0 NOT NULL,
	`eta_s` integer,
	`cancel_requested` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `one_active_run_per_job` ON `runs` (`job_id`) WHERE status IN ('queued','checking','running');--> statement-breakpoint
CREATE INDEX `runs_job_idx` ON `runs` (`job_id`,`id`);