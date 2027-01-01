# Award nominations

The public nomination form offers the 26 commemorative awards. The allocation chart provides 25 seats at each recognition level: Senior (Distinguished Fellows), Mid-career (Excellence), and Young (Rising Achievers). That is 75 seats. Economics & Public Policy has one seat at each level on Dr. Amartya Sen Award; Dr. Manmohan Singh Award has no allocation seats. The three special medals are not on the public form. Each medal has one seat and no recognition division. Membership registration uses the same 26 labels and does not limit how many a person may select.

## Public nomination closed gate

Public nominations are closed by default.

- **Backend:** `AWARD_NOMINATION_CLOSED` is true unless the process environment sets `AWARD_NOMINATION_CLOSED=false`. Any other value, or an unset variable, keeps nominations closed. `POST /public/awards/:slug/nominations` returns `403` with message `Award nomination closed` before validation or persistence. Vitest sets `AWARD_NOMINATION_CLOSED=false` so the open-path integration suite can still submit; a separate closed-gate suite forces the gate on.
- **Frontend:** `AWARD_NOMINATION_CLOSED` is a build-time constant in the SPA domain module (currently `true`). When true, the nomination page shows `Award nomination closed`, disables the form, and does not call submit. The home page also states that public award nominations are closed. Reopening the UI requires changing that constant and rebuilding the SPA; it is independent of the API environment flag.
- **Operators:** To accept nominations again, set the API env to `false` and rebuild the frontend with the closed constant set to `false`. Leaving only one side open still blocks users (UI read-only, or API `403`).

`GET /public/awards/:slug/nomination-availability` and administrator nomination routes are unchanged by the closed gate.

`GET /public/awards/:slug/nomination-availability` returns `{ seats }` with `awardCode`, `division`, `used`, `limit`, and `closed`. It does not return nominee names, email addresses, or other nomination fields. The response uses `Cache-Control: no-store`. An unknown ceremony returns 404. Seats with `limit` 0 (including Manmohan Singh) are omitted from the catalogue.

While nominations are open, every commemorative award and recognition division with a positive seat limit stays selectable. A previous nomination does not disable a choice or reject a later one. The same nominee email still updates the row it already holds for that award. `GET /public/awards/:slug/nomination-availability` still reports `used`, `limit`, and `closed` for allocation tracking. Deleting a nomination lowers the used count on the next availability read.

More than one nomination may be stored for the same award and division. There is no database unique index on that pair, because existing rows may already share an award and division and medal rows have no division.

The administrator export (`GET /admin/award-nominations/export`, Excel or CSV) does not remove nominations. The Excel file can be imported from All Members (`POST /admin/members/import-award-nominees`). Each new nominee email becomes a pending membership application with professional type `Award Nominee`. That category is not charged a registration fee and is not offered on the public registration form. The nomination list stays as it was. Approving that application sends the same membership acknowledgement as any other approval: the welcome message, the Member ID, and the two certificate PDFs. A failed send can be retried from the member review, and a later certificate email uses the same action as for other approved members.

From the nomination View dialog, an administrator can email the nominee a congratulatory letter (`POST /admin/award-nominations/:id/nominee-email`). The letter greets the nominee by the recorded name, names the award and recognition division, and is signed by Prof. Suresh Sathyanarayanan, Chief Research Officer. A medal nomination names the medal only. The letter does not include the reference, the nomination statement, a Member ID, or certificates. A failed send stays on the nomination and can be retried from the same dialog. Once the letter is delivered, another send is refused, and the nominations list shows that delivery time in the Acknowledgement column. A row with no nominee notice still shows the nominator acknowledgement recorded at submission, or “Not sent” when neither email has gone out. The nominator acknowledgement itself is unchanged.

## Public awards announcement

Public pages, including the home page, open without the Second International Awards announcement dialog. `PublicLayout` does not mount `AwardAnnouncementDialog`. Visitors still reach the ceremony from the Awards item in the public navbar, which opens `/awards/second-international` and the related ceremony routes. Later edits to the public layout must keep that dialog unmounted unless the announcement is meant to return.

From `frontend`:

```bash
node --test tests/public-layout-award-dialog.test.cjs
```
