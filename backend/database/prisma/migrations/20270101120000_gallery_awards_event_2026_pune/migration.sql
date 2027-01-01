-- Add Awards subcategory "Event 2026, Pune" ahead of Event 2025.
-- Safe no-op when no Awards album exists. Unique key is (categoryId, name).

INSERT INTO `GallerySubcategory` (`id`, `categoryId`, `name`, `displayOrder`, `createdAt`, `updatedAt`)
SELECT
  CONCAT('galsub26pune_', `a`.`id`),
  `a`.`id`,
  'Event 2026, Pune',
  1,
  CURRENT_TIMESTAMP(3),
  CURRENT_TIMESTAMP(3)
FROM `GalleryAlbum` AS `a`
WHERE LOWER(`a`.`label`) = 'awards'
  AND NOT EXISTS (
    SELECT 1
    FROM `GallerySubcategory` AS `s`
    WHERE `s`.`categoryId` = `a`.`id`
      AND `s`.`name` = 'Event 2026, Pune'
  );

UPDATE `GallerySubcategory` AS `s`
INNER JOIN `GalleryAlbum` AS `a` ON `a`.`id` = `s`.`categoryId`
SET `s`.`displayOrder` = 1, `s`.`updatedAt` = CURRENT_TIMESTAMP(3)
WHERE LOWER(`a`.`label`) = 'awards'
  AND `s`.`name` = 'Event 2026, Pune';

UPDATE `GallerySubcategory` AS `s`
INNER JOIN `GalleryAlbum` AS `a` ON `a`.`id` = `s`.`categoryId`
SET `s`.`displayOrder` = 2, `s`.`updatedAt` = CURRENT_TIMESTAMP(3)
WHERE LOWER(`a`.`label`) = 'awards'
  AND `s`.`name` = 'Event 2025';

UPDATE `GallerySubcategory` AS `s`
INNER JOIN `GalleryAlbum` AS `a` ON `a`.`id` = `s`.`categoryId`
SET `s`.`displayOrder` = 3, `s`.`updatedAt` = CURRENT_TIMESTAMP(3)
WHERE LOWER(`a`.`label`) = 'awards'
  AND `s`.`name` = 'NASA';

UPDATE `GallerySubcategory` AS `s`
INNER JOIN `GalleryAlbum` AS `a` ON `a`.`id` = `s`.`categoryId`
SET `s`.`displayOrder` = 4, `s`.`updatedAt` = CURRENT_TIMESTAMP(3)
WHERE LOWER(`a`.`label`) = 'awards'
  AND `s`.`name` = 'Convocation';

UPDATE `GallerySubcategory` AS `s`
INNER JOIN `GalleryAlbum` AS `a` ON `a`.`id` = `s`.`categoryId`
SET `s`.`displayOrder` = 5, `s`.`updatedAt` = CURRENT_TIMESTAMP(3)
WHERE LOWER(`a`.`label`) = 'awards'
  AND `s`.`name` = 'Lab Visit';

UPDATE `GallerySubcategory` AS `s`
INNER JOIN `GalleryAlbum` AS `a` ON `a`.`id` = `s`.`categoryId`
SET `s`.`displayOrder` = 6, `s`.`updatedAt` = CURRENT_TIMESTAMP(3)
WHERE LOWER(`a`.`label`) = 'awards'
  AND `s`.`name` = 'Coaching';
