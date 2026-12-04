-- Restore the published awards-ceremony description to the original 25-category catalogue.
UPDATE `Event`
SET
  `shortDescription` = 'The Second International IFSMHP Awards Ceremony recognises 75 recipients across scientific, literary, and social disciplines at Azam Campus, Pune.',
  `longDescription` = 'The Second International IFSMHP Awards Ceremony will be held on 26 December 2026 at A.R. Shaikh Assembly Hall (Azam Campus), Pune.\n\nTwenty-five commemorative award categories are presented under three recognition divisions (Senior, Mid-career, and Young), for a total of 75 recipients.\n\nNomination is separate from IFSMHP membership. Register interest or open the nomination form from the awards ceremony page.'
WHERE `slug` = 'second-international-ifsmhp-awards-2026'
  AND `shortDescription` LIKE '%96 recipients%';
