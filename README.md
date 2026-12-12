# Marketing planner

Wetility's marketing planner: initiatives and business as usual, budgets and spending gates,
revenue and funnel, target audiences, content and martech, suppliers and partners.
Everyone with the team password sees and edits the same plans.

## How it runs

- `server.js` is a small Node server with no dependencies. It serves the page, checks the
  team password and stores all plans in one JSON file.
- `public/index.html` is the planner page.
- `seed/initial-data.json` holds the plans the server starts with the first time, when it has
  no data file yet. After that it is never read again.

## Railway settings

| Setting | Value |
|---|---|
| Volume | mounted at `/data` (plans are saved here) |
| `APP_PASSWORD` | the team password |
| `DATA_DIR` | `/data` |
| `SESSION_SECRET` | optional; a long random value. Changing it signs everyone out. |

Run one replica only: the data file sits on one volume.
The server keeps a daily copy of the data (the last 14 days) on the volume.
"Export data" in the page header downloads everything as JSON.

## Run it locally

```
APP_PASSWORD=choose-one node server.js
```

Then open http://localhost:3000. Data goes to `./data/` (ignored by git).

## Update the page from the claude.ai version

The page started as a claude.ai artifact. To bring changes across:

```
node tools/build-page.js "path/to/artifact/index.html"
```

Add `--seed` to also rewrite the seed file from the artifact's embedded snapshot.
