-- Flughafen-Abos: Benachrichtigung bei Anmeldestart und vor Anmeldeschluss
CREATE TABLE `AirportSubscription` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userCID` INTEGER NOT NULL,
    `icao` VARCHAR(4) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `AirportSubscription_userCID_icao_key`(`userCID`, `icao`),
    INDEX `AirportSubscription_icao_idx`(`icao`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `AirportSubscription` ADD CONSTRAINT `AirportSubscription_userCID_fkey` FOREIGN KEY (`userCID`) REFERENCES `User`(`cid`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `Event` ADD COLUMN `subscribersSignupNotifiedAt` DATETIME(3) NULL,
    ADD COLUMN `subscribersDeadlineNotifiedAt` DATETIME(3) NULL;

-- Bestehende Events gelten als erledigt, damit nach dem Deploy nichts
-- rückwirkend verschickt wird.
UPDATE `Event` SET `subscribersSignupNotifiedAt` = CURRENT_TIMESTAMP(3)
    WHERE `status` IN ('SIGNUP_OPEN', 'SIGNUP_CLOSED', 'ROSTER_PUBLISHED', 'CANCELLED');
