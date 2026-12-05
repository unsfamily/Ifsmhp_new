-- AlterTable
ALTER TABLE `AwardNomination` ADD COLUMN `nomineeEmailAttempts` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `nomineeEmailError` TEXT NULL,
    ADD COLUMN `nomineeEmailSentAt` DATETIME(3) NULL;
