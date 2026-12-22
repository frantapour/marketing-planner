"use strict";
const Lab = (() => {
  const act = (label, cmd) => btn(label, "Lab." + cmd, "", "primary");
  const current = () => multiState().list[pIndex];
  function configure(type, j, demo = false) {
    const p = current(),
      c = p.channels[j];
    if (type === "pairs") {
      p.pool ??= Math.max(100000, p.market || 0);
      p.channels.forEach((a, k) => {
        a.reach ??= Math.round(p.pool * (k ? 0.35 : 0.5));
        a.freq ??= 3;
        a.repeat ??= 50;
        a.pairs ??= [];
        for (let i = 0; i < k; i++) a.pairs[i] ??= 30;
      });
      p.matrix = true;
    }
    if (type === "gates") {
      const main = p.family === "Solar subscription";
      const prompts = [
        "Can this customer afford the offer?",
        "Is there an urgent need or desire?",
        "Does the offer solve it for this customer?",
        "Can this person make the decision?",
        "Does this purchase fit their wider plans?",
      ];
      const solar = [
        "Is the monthly bill high enough for the offer to make sense?",
        "Is a lower bill or reliable backup a priority now?",
        "Are location, meter and roof suitable?",
        "Does the applicant have authority over the roof?",
        "Do the subscription term and affordability checks fit?",
      ];
      c.gates = (main ? solar : prompts).map((label, k) => ({
        label,
        pass: [85, 90, 85, 95, 90][k],
        later: [35, 90, 10, 60, 30][k],
      }));
      c.screening = true;
    }
    if (type === "tests")
      c.tests = ["A", "B"].map((v, k) => ({
        version: "01",
        id: demo ? "Example " + v : "",
        brief: "",
        proof: "",
        cost: null,
        responses: null,
        ...(demo
          ? {
              sample: 400,
              stop: 270 + 35 * k,
              hold: 190 + 35 * k,
              act: 85 + 36 * k,
              fit: 40 + 50 * k,
              brand: 220 + 9 * k,
              usp: 185 + 35 * k,
              trust: 170 + 15 * k,
            }
          : {}),
      }));
    save();
  }
  function duplicate(p, r, ready) {
    if (!p.channels.length) return "";
    const link = () =>
      act("Set up overlap assumptions", "configure('pairs',0)");
    if (p.matrix === undefined)
      return card(
        "How many people will we reach once?",
        "Estimate each pair’s shared audience for this product and month. The planner currently uses the duplicate response rates in Channels & funnel.",
        link() +
          note(
            "Setup starts with illustrative reach, frequency and intersections. Replace them with compatible audience research.",
          ),
      );
    const a = ready && r.audience;
    return (
      card(
        "Reach across the mix",
        "The audience pool counts people or households who could see the message. Keep the same unit across sources. It can be larger than the eligible market.",
        fields(p, [
          N("pool", "Total relevant audience"),
          ["matrix", "Use modelled duplication in allocation", "checkbox"],
          ["reachSource", "Audience research source and dates"],
        ]) +
          (a
            ? (() => {
                const net = r.resp,
                  gross = r.channels.reduce((s, z) => s + z.qty, 0);
                const loss = r.channels.reduce(
                  (s, z) => s + (z.spend * z.c.overlap) / 100,
                  0,
                );
                return note(
                  "At this allocation, " +
                    md(gross - net) +
                    " of " +
                    md(gross) +
                    " responses duplicate earlier contacts. The cost per distinct response is " +
                    R(ratio(r.spend, net)) +
                    " compared with " +
                    R(ratio(r.spend, gross)) +
                    " per raw response. " +
                    R(loss) +
                    " is associated with duplication. This amount is not necessarily recoverable.",
                );
              })() +
              grid(
                stat(
                  "Unique reach",
                  num(a.unique),
                  pct(ratio(a.unique, p.pool)) + " of pool",
                ) +
                  stat(
                    "Repeat reach",
                    num(a.gross - a.unique),
                    "Across sources",
                  ) +
                  stat(
                    "Average frequency",
                    md(ratio(a.impressions, a.unique)),
                    "Impressions per person reached",
                  ) +
                  stat(
                    "Cost per unique",
                    R(ratio(r.spend, a.unique)),
                    "Allocated media and field",
                  ),
              ) +
              table(
                [
                  "Channel",
                  "Funded reach",
                  "Added reach",
                  "Shared reach",
                  "Response loss",
                  "Duplicate responses",
                ],
                a.rows.map((z, j) => [
                  E(p.channels[j].channel),
                  num(z.reach),
                  num(z.fresh),
                  num(z.repeated),
                  pct(z.loss / 100),
                  md(
                    r.channels
                      .filter((v) => v.j === j)
                      .reduce((s, v) => s + (v.qty * z.loss) / 100, 0),
                  ),
                ]),
              )
            : "") +
          note(
            "Each intersection is a percentage of the smaller funded audience. Reach scales with responses purchased. Earlier rows receive first credit. Multiple intersections use conditional independence, capped at the pool. Only the specified share of repeated exposure duplicates replies. This replaces the manual duplicate rate.",
          ),
      ) +
      p.channels
        .map((c, j) =>
          card(
            E(c.channel) + " · " + E(c.role),
            c.enabled
              ? "Use reach at the maximum paid response volume."
              : "Excluded from allocation.",
            c.pairs?.length >= j
              ? fields(c, [
                  N("reach", "Reach at full volume"),
                  N("freq", "Impressions per person"),
                  P("repeat", "Repeat audience duplicating responses"),
                ]) +
                  fields(
                    c.pairs,
                    p.channels
                      .slice(0, j)
                      .map((x, k) => P(k, "Shared with " + x.channel)),
                  )
              : link(),
          ),
        )
        .join("")
    );
  }
  function gates(p, r, ready) {
    return (
      card(
        "Who should sales contact?",
        "Screen at the conversion destination. Ask each question only of people who passed the previous one. Record aggregate rates only.",
        note(
          "Sales effort is charged only to those who qualify. Nurture means follow up later with permission. Deselect means stop this offer. No customer records are changed.",
        ),
      ) +
      p.channels
        .map((c, j) => {
          if (!c.gates)
            return card(
              E(c.channel) + " → " + E(c.route),
              "Manual qualification · " + pct(c.q / 100),
              act("Set up five checks", "configure('gates'," + j + ")") +
                " <span class='small'>Starts with example pass rates</span>",
            );
          const n = ready
            ? r.channels
                .filter((v) => v.j === j)
                .reduce((s, v) => s + v.qty * (1 - v.c.overlap / 100), 0)
            : 100;
          const z = qualify(c, n),
            validRates = c.gates.every((g) =>
              [g.pass, g.later].every((x) => valid(x) && x >= 0 && x <= 100),
            );
          return card(
            E(c.channel) + " → " + E(c.route),
            E(c.filter || p.promise),
            fields(c, [
              [
                "screening",
                "Use these checks instead of the manual qualification rate",
                "checkbox",
              ],
              ["filter", "Screening message"],
              ["checkSource", "Funnel evidence and dates"],
              ["nurture", "Follow-up action with permission"],
              ["decline", "Alternative for excluded customers"],
            ]) +
              (c.screening
                ? ""
                : note(
                    "Simulation only. The allocation uses the manual qualification rate until you enable these checks.",
                    "warn",
                  )) +
              (validRates
                ? grid(
                    stat(
                      "Qualified",
                      md(z.passed),
                      pct(qualify(c).passed / 100) + " pass all checks",
                    ) +
                      stat("Nurture", md(z.nurture), "Revisit later") +
                      stat("Deselect", md(z.excluded), "Stop this offer") +
                      stat(
                        "Sales hours",
                        md((z.passed * p.minutes) / 60),
                        ready
                          ? "At allocated volume"
                          : "Per 100 unique replies",
                      ),
                  )
                : note("Enter complete rates.", "warn")) +
              table(
                [
                  "Question",
                  "Pass %",
                  "Nurture % of failures",
                  "Entering",
                  "Nurture",
                  "Deselect",
                  "Pass",
                ],
                c.gates.map((g, i) => {
                  const v = z.steps[i],
                    numField = (k, title) =>
                      field(
                        g,
                        k,
                        "",
                        "number",
                        "",
                        'max="100" title="' + title + " " + (i + 1) + '"',
                      );
                  return [
                    field(
                      g,
                      "label",
                      "",
                      "area",
                      "",
                      'title="Question ' + (i + 1) + '"',
                    ),
                    numField("pass", "Pass"),
                    numField("later", "Nurture"),
                    ...[v.entered, v.wait, v.lost, v.passed].map((x) =>
                      validRates ? md(x) : "—",
                    ),
                  ];
                }),
              ) +
              '<details data-section="try-' +
              j +
              '"><summary>Test a lead against the five questions</summary><p class="small">Anonymous simulation. A follow-up or a rejection ends the journey. No record is created.</p>' +
              c.gates
                .map(
                  (g, h) =>
                    "<label>" +
                    E(g.label) +
                    '<select data-triage="' +
                    j +
                    '" onchange="Lab.triage(' +
                    j +
                    ')" ' +
                    (h ? "disabled" : "") +
                    ">" +
                    options(
                      [
                        ["", "Await answer"],
                        ["yes", "Pass"],
                        ["wait", "Follow up later"],
                        ["no", "Deselect"],
                      ],
                      "",
                    ) +
                    "</select></label>",
                )
                .join("") +
              '<p role="status" id="result-' +
              j +
              '">Awaiting answers</p></details>' +
              '<p class="small">Pass applies to entrants. Nurture applies to failures at that step. The remaining failures are deselected.</p>',
          );
        })
        .join("")
    );
  }
  function creative(p) {
    return (
      '<datalist id="creativeIds">' +
      (window.v5Assets || [])
        .map(
          (a) => '<option value="' + E(a.id) + '">' + E(a.name) + "</option>",
        )
        .join("") +
      "</datalist>" +
      card(
        "Which creative attracts the right customer?",
        "Compare two randomly split groups of the same target audience, on the same medium with the same offer and test period.",
        note(
          "Count people once per arm. Stop → Hold → Act → Qualified action uses nested counts. Measure brand recall, USP understanding and trust across the entire sample. An intention in research is separate from an observed response in a paid pilot.",
        ),
      ) +
      p.channels
        .map((c, j) => {
          const title = E(c.channel) + " → " + E(c.route);
          if (!c.tests)
            return card(
              title,
              "Record aggregate results before rollout.",
              '<div class="row">' +
                act("Start A/B pre-test", "configure('tests'," + j + ")") +
                btn("Try example", "Lab.configure('tests'," + j + ",true)") +
                "</div>",
            );
          const [a, b] = c.tests.map(pretest);
          const winner =
            a && b ? (a.low > b.high ? "A" : b.low > a.high ? "B" : "") : "";
          const keys = [
            ["sample", "People exposed"],
            ["stop", "Stopped"],
            ["hold", "Held attention"],
            ["act", "Took action"],
            ["fit", "Qualified actions"],
            ["brand", "Recalled brand"],
            ["usp", "Understood USP"],
            ["trust", "Trusted claim"],
          ];
          return card(
            title,
            "Use the creative ID from the placement register. Define attention and action consistently for this medium.",
            (a && b
              ? table(
                  [
                    "Variant",
                    "Stop",
                    "Hold | stop",
                    "Act | hold",
                    "Brand recall",
                    "USP",
                    "Trust",
                    "Qualified / exposed",
                    "95% interval",
                  ],
                  [a, b].map((x, k) => [
                    E(c.tests[k].id || "AB"[k]),
                    ...[
                      x.stop,
                      x.hold,
                      x.act,
                      x.brand,
                      x.usp,
                      x.trust,
                      x.fit,
                    ].map(pct),
                    pct(x.low) + " – " + pct(x.high),
                  ]),
                ) +
                note(
                  (winner
                    ? "Prioritise " + winner + " for a field pilot."
                    : "No clear separation. Collect more evidence.") +
                    " The ranges are Wilson intervals for qualified action rates. Non-overlap is a conservative screening rule. Verify the result with paid traffic.",
                )
              : note(
                  "Enter whole counts. Exposure ≥ Stop ≥ Hold ≥ Act ≥ qualified actions. Each recall, understanding or trust count must fit the sample.",
                  "warn",
                )) +
              '<div class="variants">' +
              c.tests
                .map(
                  (t, k) =>
                    "<div><h3>Variant " +
                    "AB"[k] +
                    "</h3>" +
                    fields(t, [
                      ["id", "Creative ID", "text", "", "list=creativeIds"],
                      ["version", "Creative version"],
                      A("brief", "Hook, proof and call to action"),
                      ...keys.map(([key, l]) => N(key, l)),
                      N("cost", "Paid pilot spend (R)"),
                      N("responses", "Observed raw responses"),
                      ["proof", "Pilot source and dates"],
                    ]) +
                    "</div>",
                )
                .join("") +
              "</div>" +
              fields(c, [
                [
                  "useTest",
                  "Apply verified field cost per response",
                  [
                    ["A", "Pilot A"],
                    ["B", "Pilot B"],
                  ],
                ],
              ]) +
              '<p class="small">Leave blank to retain manual cost. A pilot replaces only the base response cost. Enter matched qualification and close rates separately.</p>' +
              '<div class="row">' +
              (a && b
                ? ["A", "B"]
                    .map((v, k) =>
                      btn(
                        "Prepare placement " + v,
                        "Lab.prepare(" + j + "," + k + ")",
                      ),
                    )
                    .join("")
                : "") +
              btn("Remove pre-test", "Lab.remove(" + j + ")") +
              "</div>",
          );
        })
        .join("")
    );
  }
  return {
    configure,
    triage(j) {
      const c = current().channels[j];
      let stop = false,
        result = "Qualified · send to sales via " + c.route;
      for (const el of document.querySelectorAll('[data-triage="' + j + '"]')) {
        el.disabled = stop;
        if (stop) {
          el.value = "";
          continue;
        }
        if (el.value !== "yes") {
          stop = true;
          result =
            el.value === "wait"
              ? "Nurture · " + (c.nurture || "Request permission to follow up")
              : el.value === "no"
                ? "Deselect · " + (c.decline || "Stop this offer")
                : "Awaiting answers";
        }
      }
      $("result-" + j).textContent = result;
    },
    async prepare(j, k) {
      const p = current(),
        c = p.channels[j],
        t = c.tests[k];
      if (!pretest(t) || !t.id?.trim() || !t.version?.trim())
        return toast("Complete the variant, ID and version first.");
      await Studio.linkAsset({
        product: p.name,
        creative: t.id,
        version: t.version,
        channel: c.channel,
        route: c.route,
        role: c.role,
        message: t.brief || c.message || p.promise,
        campaign: p.name,
      });
    },
    remove(j) {
      if (confirm("Remove both variants from this draft?")) {
        const c = current().channels[j];
        delete c.tests;
        delete c.useTest;
        save();
      }
    },
    show(p, r, ready, step) {
      return step === 3
        ? duplicate(p, r, ready)
        : step === 4
          ? gates(p, r, ready)
          : creative(p);
    },
  };
})();
