# Portfolio planner · V4 staging

Run from this folder with Node 20 or later. Run `npm test`, set a unique `STAGING_PASSWORD` of at least 24 characters in the host environment, then run `npm start`. The username is `planner`. Use HTTPS on Railway. Only GET /healthz is open without authentication. Staging runs preview.js in isolation. Do not copy production variables, volumes or seed files. The separate /portfolio route in the parent app uses its existing sign-in.

Use synthetic scenarios only. The example rates and limits are assumptions. Keep a JSON backup before closing the tab. Treat exported files as private. Only the portfolio portion of a compatible V4 backup is imported.

## Decision rules

- Budget mode maximises incremental contribution after variable costs, media and the fixed reserve. Shared sales hours, spendable budget, remaining fulfilment capacity, eligible market and channel volumes constrain the answer.
- Target mode estimates minimum spend for the highest common achievable fraction of requested monthly completions. It can exceed the available budget. Review the gap before allocating funds.
- The single-product comparison applies the full budget, reserve and hours to one product. It maximises expected monthly volume from profitable channels, breaking ties by contribution and then by cost. The accompanying target calculation relaxes the budget to show the funding requirement or the feasible volume.
- Each source has one destination. Assumed duplicate responses reduce effective volume before qualification. Enter the residual overlap after giving credit once. The model does not infer pairwise audience overlap or cross-product cannibalisation.
- Each channel has a base and higher cost band. Reject bands without positive incremental margin or above the incremental acquisition cost limit. Expected completions can be fractional. Deferred completions consume market potential but require a separate booking in later months.
- Compare a frozen forecast with actuals on matched definitions. Sensitivities reoptimise the mix. The test and control calculation is descriptive and requires comparable populations.

Before production use, validate rates, cohort timing and finance definitions, agree on authoritative data sources and implement shared storage, scoped permissions and a change history. No production migration is included.
