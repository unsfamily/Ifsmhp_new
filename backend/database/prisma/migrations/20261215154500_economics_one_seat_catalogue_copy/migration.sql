-- Economics & Public Policy allocation is one seat per recognition level (75 recipients total).
UPDATE `Event`
SET
  `shortDescription` = 'The Second International IFSMHP Awards Ceremony recognises 75 recipients across scientific, literary, and social disciplines at Azam Campus, Pune.',
  `longDescription` = 'The Second International IFSMHP Awards Ceremony will be held on 26 December 2026 at A.R. Shaikh Assembly Hall (Azam Campus), Pune.\n\nTwenty-five recognition seats are presented under each of three divisions (Senior, Mid-career, and Young), for a total of 75 recipients.\n\nNomination is separate from IFSMHP membership. Register interest or open the nomination form from the awards ceremony page.'
WHERE `slug` = 'second-international-ifsmhp-awards-2026'
  AND (
    `shortDescription` LIKE '%78 recipients%'
    OR `longDescription` LIKE '%Twenty-six commemorative%'
    OR `longDescription` LIKE '%78 recipients%'
  );
