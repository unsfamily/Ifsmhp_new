# Award nominations

The public nomination form offers the 32 commemorative awards. The original 25 remain, and seven poster categories are included: aerospace and space sciences, space science and applications, nuclear science, biotechnology, dairy science and rural development, surgery, and traditional medicine. The allocation chart gives each named award one seat at each recognition level: Senior (Distinguished Fellows), Mid-career (Excellence), and Young (Rising Achievers). That is 96 seats. The three special medals are not on the public form. Each medal has one seat and no recognition division. Membership registration uses the same 32 labels and does not limit how many a person may select.

`GET /public/awards/:slug/nomination-availability` returns `{ seats }` with `awardCode`, `division`, `used`, `limit`, and `closed`. It does not return nominee names, email addresses, or other nomination fields. The response uses `Cache-Control: no-store`. An unknown ceremony returns 404.

Every commemorative award and recognition division stays selectable. A previous nomination does not disable a choice or reject a later one. The same nominee email still updates the row it already holds for that award. `GET /public/awards/:slug/nomination-availability` still reports `used`, `limit`, and `closed` for allocation tracking. Deleting a nomination lowers the used count on the next availability read.

More than one nomination may be stored for the same award and division. There is no database unique index on that pair, because existing rows may already share an award and division and medal rows have no division.
