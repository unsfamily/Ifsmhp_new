# Award nominations

The public nomination form offers the 25 commemorative awards. The allocation chart gives each named award one seat at each recognition level: Senior (Distinguished Fellows), Mid-career (Excellence), and Young (Rising Achievers). That is 75 seats. The three special medals are not on the public form. Each medal has one seat and no recognition division.

`GET /public/awards/:slug/nomination-availability` returns `{ seats }` with `awardCode`, `division`, `used`, `limit`, and `closed`. It does not return nominee names, email addresses, or other nomination fields. The response uses `Cache-Control: no-store`. An unknown ceremony returns 404.

The form disables an award for the selected level, and that level for the selected award, when `closed` is true. The notice reads “Disabled awards have already been nominated.” If the availability request fails, the choices stay enabled. `POST /public/awards/:slug/nominations` still rejects a full seat with 422 and the message “This award has already been nominated.” The same nominee email may update the row it already holds for that award. A different email cannot take a full award and division. Deleting the nomination in the admin list frees the seat on the next availability read.

Two submissions that pass the count at the same moment can both be stored. The count runs inside the save transaction and does not add a new database unique index, because existing rows may already share an award and division and medal rows have no division.
