ALTER TABLE `books` ADD `translation` longtext;--> statement-breakpoint
ALTER TABLE `books` ADD `translationStatus` enum('none','processing','ready','failed') DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE `books` ADD `translationProgress` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `books` ADD `translationError` varchar(500);