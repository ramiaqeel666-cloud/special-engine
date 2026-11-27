CREATE TABLE IF NOT EXISTS `site_notifications` (
  `id` int AUTO_INCREMENT NOT NULL,
  `title` varchar(120) NOT NULL,
  `message` text NOT NULL,
  `kind` enum('info','success','warning') NOT NULL DEFAULT 'info',
  `active` boolean NOT NULL DEFAULT true,
  `createdAt` timestamp NOT NULL DEFAULT (now()),
  `updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `site_notifications_id` PRIMARY KEY(`id`),
  INDEX `site_notifications_active_created_idx` (`active`, `createdAt`)
);
