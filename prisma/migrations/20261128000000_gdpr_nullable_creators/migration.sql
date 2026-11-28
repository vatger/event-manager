-- DSGVO-Löschung: Einträge, die eine gelöschte Person für andere angelegt
-- hat, bleiben erhalten – nur der Verweis auf sie wird entfernt.

-- Notizen zu Nutzern: Verfasser darf fehlen
ALTER TABLE `UserComment` DROP FOREIGN KEY `UserComment_authorCID_fkey`;
ALTER TABLE `UserComment` MODIFY `authorCID` INTEGER NULL;
ALTER TABLE `UserComment` ADD CONSTRAINT `UserComment_authorCID_fkey` FOREIGN KEY (`authorCID`) REFERENCES `User`(`cid`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Gesperrte Kalendertage: Ersteller darf fehlen
ALTER TABLE `CalendarBlockedDate` DROP FOREIGN KEY `CalendarBlockedDate_createdById_fkey`;
ALTER TABLE `CalendarBlockedDate` MODIFY `createdById` INTEGER NULL;
ALTER TABLE `CalendarBlockedDate` ADD CONSTRAINT `CalendarBlockedDate_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- API-Tokens: Ersteller darf fehlen
ALTER TABLE `ApiToken` MODIFY `createdByCID` INTEGER NULL;
