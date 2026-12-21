# Marketing planner

Wetility's marketing planner: initiatives and business as usual, budgets and spending gates,
revenue and funnel, target audiences, content and martech, suppliers and partners.
Everyone signs in with their own email and password and sees the same plans.

## How it runs

- `server.js` is a small Node server with no dependencies. It serves the page, signs people in
  and stores all plans in one JSON file and all people in another.
- `pages.js` has the sign-in, admin setup and set-password pages.
- `public/people.html` is where admins add people and everyone can change their password.
- `public/index.html` is the planner page.
- `seed/initial-data.json` holds the plans the server starts with the first time, when it has
  no data file yet. After that it is never read again.

## Railway settings

| Setting | Value |
|---|---|
| Volume | mounted at `/data` (plans are saved here) |
| `ADMIN_EMAILS` | admin emails, comma separated. They are always admins. |
| `SETUP_CODE` | lets an admin in `ADMIN_EMAILS` choose a first password at `/setup` (falls back to `APP_PASSWORD`) |
| `DATA_DIR` | `/data` |
| `SESSION_SECRET` | a long random value. Changing it signs everyone out. |

## People and access

- Admins open **People** in the planner header, add an email and an access level, and send the
  person the link shown. The link works once, for 7 days, and lets them choose a password.
- Access levels: **Can edit**, **Finance editor**, **View only** (sees plans, saves nothing), **Admin** (also manages people).
- **Finance editor** can change budgets, budget options, caps, budget types, actuals files and rules, the
  Freshsales setup and report commentary. The server refuses any other change (campaign plans, audiences,
  content, suppliers, new or deleted initiatives).
- The last active admin cannot be demoted, turned off or removed.
- Forgot password: an admin makes a new link. Turning access off signs the person out at once.
- No email is sent by the app: admins share links themselves.
- Each saved change records who made it.

## Month close

The **Month close** tab closes one month for the initiatives in scope (brand and budget filters at the top):
1. Month and scope, 2. Bring in data (finance and lead files, ad platform and CRM feeds; a missing source says
"not loaded", "late" or "not configured", never zero), 3. Review mappings, 4. Reconcile, 5. Review and approve,
6. Publish and export.

- Remaining = planned − actual (negative = overspend). Spend variance = actual − planned, only where actuals exist
  (positive = overspend).
- Blocking exceptions (month not over, no budget, finance spend unavailable, unassigned spend above the larger of
  R1,000 or 1%, an initiative with plan but no actual) must be fixed or accepted with a reason before sending for review.
- States: Draft, Ready for review, Changes requested, Approved, Published. Admins and Finance editors approve,
  never a close they prepared. Approved figures are frozen; if saved actuals change later the tab says so.
  Reopening needs a reason and starts a new version; earlier approved versions are kept.
- Stored in `settings/closes`, changed only through `/api/close`, so the server enforces these rules.
  Every step is in the close's activity list and in the People and access log on History.
- The CSV export is built from the approved version, or labelled DRAFT.

## History and undo (admins)

- Every saved change is kept in `history.jsonl` on the volume, with the time and who made it.
- **History** in the planner header (admins only) shows recent changes, each with **Undo**.
- Pick a date and time to see every plan as it was then next to how it is now, and restore one
  item or everything. A restore is saved as a new change, so it can be undone too.
- Restoring one item or everything needs a reason and a final confirmation that shows what will change.
  Undoing someone else's change needs a reason too. Reasons are kept with the change.
- **People and access log** on the History page lists people added, roles and names changed, access
  turned off or on, links issued, people removed, restores, undos and imports. It is kept in
  `audit.jsonl` on the volume, append only. Passwords and link addresses are never written.
- Before each restore the server saves a copy of the data (`before-restore-*.json`, last 20 kept).
- History starts when this feature was first deployed; earlier times cannot be shown.

Run one replica only: the data file sits on one volume.
The server keeps a daily copy of plans and people (the last 14 days) on the volume.
"Export data" in the page header downloads everything as JSON.

## Plan checks

- **Overview** shows *Plan checks*: places where an initiative's own numbers disagree, such as a gate's
  cost-per-sale or cost-per-lead KPI that the plan can't meet in the months before that gate, monthly cost
  per sale swinging more than 5x, source shares not adding to 100%, missing funnel rates, revenue that
  doesn't pay back spend, or leads that cost more than the planned Digital spend. **Look** jumps to the field.
- **Acquisition funnel → Can the budget buy these leads?** takes a cost per lead for each funnel source
  (stored on the initiative by source name, in `cpl`), works out the media spend the leads need and compares
  it with planned Digital spend.

## Run it locally

```
ADMIN_EMAILS=you@example.com SETUP_CODE=choose-one node server.js
```

Then open http://localhost:3000/setup to set your password. Data goes to `./data/` (ignored by git).

## Update the page from the claude.ai version

The page started as a claude.ai artifact. To bring changes across:

```
node tools/build-page.js "path/to/artifact/index.html"
```

Add `--seed` to also rewrite the seed file from the artifact's embedded snapshot.
