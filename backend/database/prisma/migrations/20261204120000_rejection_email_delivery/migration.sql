-- AlterTable
ALTER TABLE `MembershipApplication` ADD COLUMN `rejectionEmailAttempts` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `rejectionEmailError` TEXT NULL,
    ADD COLUMN `rejectionEmailSentAt` DATETIME(3) NULL;
