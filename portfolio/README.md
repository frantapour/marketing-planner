# Portfolio planner · V4.2 staging

Run from this folder with Node 20 or later. Run `npm test`, set a unique `STAGING_PASSWORD` of at least 24 characters in the host environment, then run `npm start`. The username is `planner`. Use HTTPS on Railway. Only GET /healthz is open without authentication. Staging runs preview.js in isolation. Do not copy production variables, volumes or seed files. The separate /portfolio route in the parent app uses its existing sign-in.

Use synthetic scenarios only. The example rates and limits are assumptions. Keep a JSON backup before closing the tab. Treat exported files as private. Only the portfolio portion of a compatible V4 backup is imported.

## Decision rules

- Budget mode maximises incremental contribution after variable costs, media and the fixed reserve. Shared sales hours, spendable budget, remaining fulfilment capacity, eligible market and channel volumes constrain the answer.
- Target mode estimates minimum spend for the highest common achievable fraction of requested monthly completions. It can exceed the available budget. Review the gap before allocating funds.
- The single-product comparison applies the full budget, reserve and hours to one product. It maximises expected monthly volume from profitable channels, breaking ties by contribution and then by cost. The accompanying target calculation relaxes the budget to show the funding requirement or the feasible volume.
- Each source has one destination. Assumed duplicate responses reduce effective volume before qualification. Enter the residual overlap after giving credit once. The model does not infer pairwise audience overlap or cross-product cannibalisation.
- Each channel has a base and higher cost band. Reject bands without positive incremental margin or above the incremental acquisition cost limit. Expected completions can be fractional. Deferred completions consume market potential but require a separate booking in later months.
- Compare a frozen forecast with actuals on matched definitions. Sensitivities reoptimise the mix. The test and control calculation is descriptive and requires comparable populations.

Before production use, validate rates, cohort timing and finance definitions, agree on authoritative data sources and implement persistent portfolio scenarios, finer permissions and a change history. No production migration is included.

## Measurement release 4.2

**Creatives** records a delivered flight in a single territory for a single reporting week. Use one creative ID across channels and change its version for different copy, role or format. Use a new flight ID for a new placement, territory, campaign, creative version or conversion route. Record only delivery for that week, even if the flight spans several weeks. Use separate names for branded and generic search. Examples of placement detail include the programme and daypart for radio, site code and panel size for outdoor, and publisher, surface and aspect ratio for social. Enter test results as percentages. Do not add reach across placements.

**Mix data** stores the KPI once per Monday, product and territory. Enter actual completed outcomes and business controls. Reconcile across systems upstream. A job is an installation only when the selected category and fulfilment process guarantee that equivalence. Use the same KPI definition for each product across time. Mark full coverage only when absent channels represent no activity. The wide CSV is an input panel for modelling. The placement CSV keeps campaign, creative and media detail. Retain the coverage and evidence columns for review, then select model variables deliberately. Use controls with business justification, test lags, saturation and held-out periods and calibrate with incrementality studies. One year is an initial screening threshold only. See [Meridian reach and frequency](https://developers.google.com/meridian/docs/advanced-modeling/reach-frequency).

**Connectors** uses manual, read-only weekly pulls. In Railway set the following variables on the staging service using restricted test accounts. Never paste credentials into records, CSVs or Git. The test service shares a single login and its users have admin access. Do not connect sensitive production accounts. Account access and field mappings require separate verification.

| Source | Railway settings | What to verify |
|---|---|---|
| [Freshsales](https://developers.freshworks.com/crm/api/) | `FRESHSALES_DOMAIN`, `FRESHSALES_VIEW_ID`, `FRESHSALES_API_KEY` | Use a numeric deal view ID and a tenant alias or supported hostname. Counts new deals by creation date within the current view. |
| [Zuper](https://developers.zuper.co/docs/graphql-jobs) | `ZUPER_REGION`, `ZUPER_CATEGORY_UID`, `ZUPER_API_KEY` | Enter the regional prefix, e.g. `us-west-1c`. Requires Zuper GraphQL beta. Counts the first Completed status of jobs currently completed, closed or paid. Verify category, rework and territory before mapping. |
| [Windsor.ai](https://windsor.ai/api-documentation/) | `WINDSOR_API_KEY`, `WINDSOR_NETWORK`, `WINDSOR_CURRENCY` | Select `facebook`, `google_ads` or `tiktok`, one per pull. Confirm all accounts use ZAR and set `ZAR`. Verify ad, account and campaign IDs are available. Meta requests publisher and position. Complete other placement details manually. Map a delivery key once per week. Do not assign a national figure to multiple geographies. |
| [Amplitude](https://amplitude.com/docs/apis/analytics/dashboard-rest) | `AMPLITUDE_API_KEY`, `AMPLITUDE_SECRET_KEY`, `AMPLITUDE_EVENT`, optional `AMPLITUDE_REGION` | Use `EU` for EU projects, otherwise the US endpoint. Match the exact event name and project timezone. Totals count events, including repeat actions. |
| [respond.io](https://developers.respond.io/docs/api/0759d02787ab3-list-the-contacts) | `RESPOND_API_TOKEN` | Check developer API access and the createdAt filter in the test workspace. Counts new contacts, regardless of message count. |

Choose a completed week in South African time and compare totals to the native report. The source application timezone must match. Pulling the same week and scope again replaces the source report. Reviewed placements and outcomes stay unchanged until an editor updates them. Daily signals are available as a separate export. Upstream records with contact details are reduced in memory and never written to the measurement file. Set up one workspace per source and avoid changing scopes without first exporting history. Partial or failed responses must be investigated before use.

### Operation and access

- The preview uses `RAILWAY_VOLUME_MOUNT_PATH` (mounted at `/measurement` in staging). Without a directory, the registry is read-only. The parent app uses its own `DATA_DIR` with its existing authentication. Admins can read, edit, remove and pull. Editors can add and update. Finance and viewer roles can read. Neither interface can modify provider data.
- Keep one server replica. The register uses atomic replacement, revision checks and a 24 MiB file limit. Use CSV templates for backfill in batches of up to 2,000 new records. A duplicate rejects the entire import. Keep regular exports separately. Portfolio JSON backups and resets apply only to the session scenarios.
- Before production, add user-level auditing, data retention and recovery procedures, review provider access with the data owners and replace the shared staging login. No automatic budget approvals, customer-level joins or causal impact estimates are made here.

