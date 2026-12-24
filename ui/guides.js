'use strict';
// The words of the in-app help: the tour and every "How to…" guide. ui/help.js runs them.
//
// Guide: id, group, title, intro, steps, and need (who can do it; left out = everyone).
// Step:  page   the page it happens on, by its id in ui/shell.js
//        at     what to point at: a CSS selector, or 'selector::text' for the first match showing that text.
//               A list is tried in order. Prefer ids and labels, so a restyle does not break the guide.
//        title, text
//        tip    how to do it well, or what to watch for
//        open   the control only opens something: Next presses it for the person
//        act    the control changes or calculates something: only the person presses it, then the guide moves on
//        done   what must appear before the guide moves on
//        filled a field that must not be empty, where the page itself does not insist
//        leaves pressing it loads another page
//        need   leave the step out for people without this access
// v5.test.js checks ids, pages and access names; try a guide in the browser after changing a page it points at.
const NEED = { edit: ['admin', 'editor'], money: ['admin', 'editor', 'finance'], admin: ['admin'] };
const section = name => `.appnav [data-group="${name}"]`;
const f = label => `#body [aria-label="${label}"]`;

const GUIDES = [
  { id: 'tour', group: 'Start here', title: 'Take the tour', intro: 'What each part of the planner is for.', steps: [
    { page: 'overview', at: ['#todo', '#figs'], title: 'Start with what to do next', text: 'The first few things that need you, most urgent first. Click one to go straight to it.' },
    { page: 'overview', at: '#figs', title: 'See the key figures', text: 'Overview shows budget, spend, targets and what is overdue for the initiatives you can see.' },
    { page: 'overview', at: ['.toolbar', '.fold'], title: 'Choose what you are looking at', text: 'These filters change the figures on the page. The line below them always says what is included.' },
    { page: 'overview', at: '#v5-month', title: 'Decide what to fund', text: 'Pick a month and send its budget to the portfolio, which works out which products and channels to fund. Your budget is not changed.' },
    { page: 'overview', at: [section('Plan'), '.appmenu'], title: 'Plan: what we intend to do', text: 'Initiatives, the spend calendar, budgets, media plans, audience insights and suppliers.' },
    { page: 'overview', at: [section('Content'), '.appmenu'], title: 'Content: what we publish', text: 'The content calendar with every post, the library of finished files, and how each creative performed.' },
    { page: 'multi', at: '.pfHero', title: 'Portfolio: where the money works hardest', text: 'Split one month across products, and test the channel mix. Everything here is a proposal: it stays in this tab until you save a shared scenario.' },
    { page: 'actuals', at: [section('Results'), '.appmenu'], title: 'Results: what happened', text: 'Bring in actual spend and leads, close each month, then download reports.' },
    { page: 'connectors', at: [section('Data'), '.appmenu'], title: 'Data: where the figures come from', text: 'Weekly totals from your other systems. Editors also load prepared files here.' },
    { page: 'overview', at: ['.appbot', '.appmenu'], title: 'The Companion keeps watch', text: 'It reviews the plans by itself. A number here means something needs a decision from you.' },
    { page: 'overview', at: '.apphelp', title: 'Help is always here', text: 'Open Help on any page for step-by-step guides. The ones for the page you are on come first.' },
  ] },

  { id: 'routine', group: 'Start here', title: 'How to use the planner each month', intro: 'The monthly routine: plan, decide, record, close and learn.', steps: [
    { page: 'initiatives', at: ['#editor', '.toolbar', '.fold'], title: 'Keep the plan up to date', text: 'Before the month starts, every active initiative needs dates, a budget and a target.', tip: 'Everything else builds on this. A missing target or budget here leaves a gap in every later step.' },
    { page: 'overview', at: '#v5-month', title: 'Decide what to fund', text: 'Model the month before you commit money. Clear the outstanding checks shown here first.', tip: 'Compare two or three options, not one. Change a single input each time, so you know what made the difference.' },
    { page: 'multi', at: ['#team', '.pfHero'], title: 'Agree on one scenario', text: 'Save the option you prefer as a shared scenario, so everyone discusses the same numbers.', tip: 'A scenario is a proposal. Once it is agreed, change the budget on the initiative yourself.', need: 'edit' },
    { page: 'calendar', at: '#next', title: 'Check what is due each week', text: 'Look at Up next once a week and deal with late content or reviews early.' },
    { page: 'actuals', at: '#actuals', title: 'Record what happened', text: 'After month end, bring in spend and leads and match them to initiatives.', tip: 'Unmatched spend makes an initiative look cheaper than it was. Match it before reading any result.', need: 'money' },
    { page: 'close', at: '#close', title: 'Close the month', text: 'Clear the exceptions and get the figures approved, so everyone works from the same numbers.', need: 'money' },
    { page: 'reports', at: '#reports', title: 'Learn from it', text: 'Compare plan with actual, then use the real costs and conversion rates in next month\'s plan.', tip: 'This is the step that makes the recommendations better over time.' },
  ] },

  { id: 'companion', group: 'Start here', title: 'How to work with the Companion', intro: 'It looks for errors, gaps and improvements, and helps people agree.', steps: [
    { page: 'companion', at: '#tabs', title: 'Start with Needs you', text: 'Only decisions a person has to make are listed there. To check holds errors and gaps, and Ideas holds improvements.', tip: 'If Needs you is empty, nothing is waiting for you.' },
    { page: 'companion', at: ['#view .found', '#view'], title: 'Open it or set it aside', text: 'Open takes you to the plan it is about. A finding disappears by itself once the plan is put right.', tip: 'When you set something aside, say why. That is how the Companion learns what matters here.' },
    { page: 'companion', at: ['.appbot', '.appmenu'], title: 'Ask or instruct it', text: 'The Companion button opens a panel on every page. Ask answers questions from the planner. Instruct gives it a standing order, such as a warning a week before a gate, and shows how it understood you before you save.', tip: 'Name a brand, an initiative or a week to get a short answer.' },
    { page: 'companion', at: ['#tabs [data-t="growth"]', '#tabs'], title: 'Check before you spend more', text: 'Ready to grow shows whether traffic, conversion or economics holds an initiative back, and asks four questions before its budget goes up.', tip: 'Enter the most you can pay for a sale. The Companion then warns you when a sale costs more than that.' },
    { page: 'companion', at: ['#tabs [data-t="watch"]', '#tabs'], title: 'Keep the wording rules here', text: 'List the words you do not use, or have to confirm first. The Companion looks for them in every coming post and task, and warns you when messages, tests or campaigns get in each other\'s way.', tip: 'Add campaigns that run outside the planner too, so they are compared with the plans.' },
    { page: 'companion', at: ['#tabs [data-t="align"]', '#tabs'], title: 'Settle a disagreement', text: 'When two people keep changing the same figure, both views are put side by side with what each would mean. You can raise one yourself too.', tip: 'Say what matters to you, not only the figure you want. The reasons usually show the way out.' },
    { page: 'companion', at: ['#tabs [data-t="learned"]', '#tabs'], title: 'See what it has learned', text: 'Every lesson says what it is based on, and can be forgotten.' },
  ] },
  { id: 'model-month', group: 'Decide what to fund', title: 'How to choose what to fund this month', intro: 'Send a month\'s budget to the portfolio and find the best mix.', steps: [
    { page: 'overview', at: '#v5-period', title: 'Pick the month', text: 'Only months with a budget or target are listed. The amounts beside it show what is planned and what is reserved.' },
    { page: 'overview', at: '#v5-model', act: true, leaves: true, title: 'Model this month', text: 'This copies the budget and targets into the portfolio. The original budget stays as it is.' },
    { page: 'multi', at: '.pfControls', title: 'Check the limits', text: 'Budget, money already committed, and available sales hours. The mix cannot go past any of them.', tip: 'If sales hours run out first, more budget will not bring more sales. Add hours or spend less.' },
    { page: 'multi', at: '.pfHero button::Optimise mix', act: true, title: 'Optimise the mix', text: 'This splits the budget for the highest expected contribution after costs.' },
    { page: 'multi', at: '#body .card::Product allocation', title: 'Read the answer', text: 'See how much each product gets and what is holding it back. Click a product to change its assumptions.', tip: 'The Status column says what is stopping each product from growing. Fix that limit before adding money.' },
    { page: 'multi', at: ['#inputStatus', '.pfHero'], title: 'Check the inputs before you trust it', text: 'Costs and conversion rates are examples until you replace them. Do that before using the result for a real decision.' },
  ] },
  { id: 'cost-targets', group: 'Decide what to fund', title: 'How to find out what your targets cost', intro: 'Turn the question around: start from the target, not the budget.', steps: [
    { page: 'multi', at: '.pfHero button::Cost my targets', open: true, title: 'Switch to targets', text: 'The page now looks for the lowest media spend that meets every product target.' },
    { page: 'multi', at: '#body .stat', title: 'See the total', text: 'Total spend is what the plan costs. The box next to it shows whether you need more money than the reference budget.', tip: 'If you need more than the budget, lower the target, add capacity or ask for funds. Do not just raise the conversion rates.' },
    { page: 'multi', at: '#body .card::One product at a time', title: 'Look at one product', text: 'Choose a product to compare the most you can sell with the budget against the cost of its target.' },
    { page: 'multi', at: '.pfHero button::Maximise contribution', open: true, title: 'Switch back', text: 'Return to the best mix for your budget whenever you like.' },
  ] },
  { id: 'assumptions', group: 'Decide what to fund', title: 'How to change costs and conversion rates', intro: 'Replace the example rates with your own.', steps: [
    { page: 'product', at: '#body [aria-label="Product"]', title: 'Choose the product', text: 'Each product has its own targets, limits and channels.' },
    { page: 'product', at: '#body .tabs button::Offer & targets', open: true, title: 'Open Offer & targets', text: 'This is where the product\'s target, capacity and value live.' },
    { page: 'product', at: f('Monthly target'), title: 'Set the target and limits', text: 'Enter the monthly target, then the customers, delivery slots, value and cost below it.' },
    { page: 'product', at: '#body .tabs button::Channels & funnel', open: true, title: 'Open Channels & funnel', text: 'Every channel has a cost and a set of conversion rates.' },
    { page: 'product', at: f('Cost per response (R)'), title: 'Enter your real cost', text: 'Use what you actually paid per response. The conversion rates are in the same block.', tip: 'Use the last two or three months from Actuals, not your best month. An optimistic rate gives an optimistic plan.' },
    { page: 'product', at: '#body button::Recalculate', act: true, title: 'Recalculate', text: 'The figures at the top of the page update to match.' },
    { page: 'product', at: '#body button::All products', open: true, done: '.pfHero', title: 'Go back to all products', text: 'See how the change moves the whole mix.' },
  ] },
  { id: 'share-scenario', group: 'Decide what to fund', title: 'How to save and share a scenario', need: 'edit', intro: 'Keep a version the whole team can open.', steps: [
    { page: 'multi', at: '#teamName', title: 'Name it', text: 'Use a name others will recognise, such as "March, more field sales".' },
    { page: 'multi', at: '#saveCase', act: true, done: '#team h2::Scenario ·', title: 'Save the shared scenario', text: 'Each save makes a separate version. Budgets and month close are not changed.' },
    { page: 'overview', at: '#v5-month details:not(#setupGaps) > summary', title: 'Find it again', text: 'Shared scenarios are listed here, with who saved them and whether the plan has changed since.' },
  ] },

  { id: 'new-initiative', group: 'Plan', title: 'How to add an initiative', need: 'edit', intro: 'Create a launch or an always-on programme.', steps: [
    { page: 'initiatives', at: '#newbtn', open: true, done: '#n-name', title: 'Start a new initiative', text: 'This opens a short form. Nothing is saved yet.' },
    { page: 'initiatives', at: '#n-name', title: 'Name it', text: 'Give it a clear name, then choose the type and brand.' },
    { page: 'initiatives', at: '#n-launch', title: 'Set the dates', text: 'Choose a launch date, and an end date unless it is ongoing.' },
    { page: 'initiatives', at: '#n-go', act: true, done: '#e-budget', title: 'Create it', text: 'The initiative is saved for the team and its details open.' },
    { page: 'initiatives', at: '#e-budget', title: 'Add budget and target', text: 'Enter the total budget excluding VAT, and the quantity target beside it. Changes save as you go.', tip: 'Set a target you can measure in the CRM, such as signed or installed, so results can be matched later.' },
    { page: 'initiatives', at: '#editor [data-tab="plan"]', open: true, title: 'Spread the budget', text: 'The Budget tab sets how much is spent each month and on what.' },
    { page: 'initiatives', at: '#editor [data-tab="gates"]', open: true, title: 'Set the spending gates', text: 'Gates are the reviews that decide whether spending continues.', tip: 'Decide now what result would make you stop. It is harder to agree once the money is spent.' },
    { page: 'initiatives', at: '#editor [data-tab="overview"]', open: true, title: 'Check what is missing', text: 'The setup checklist on this tab lists what still needs filling in, with a button to each item.' },
  ] },
  { id: 'campaign-hub', group: 'Plan', title: 'How to link an initiative to Campaign Hub', need: 'edit', intro: 'Go from the budget to the brief and approvals, and back.', steps: [
    { page: 'initiatives', at: '#hub', title: 'Find the Campaign Hub box', text: 'Open an initiative. The box is on its Overview tab and lists the campaigns it covers.' },
    { page: 'initiatives', at: '#hub-id', title: 'Enter the campaign ID', text: 'Use the ID shown in Campaign Hub, such as CMP-2027-001. Add the campaign\'s web address too if you want the link to open it directly.' },
    { page: 'initiatives', at: '#hub [data-act="hubadd"]', title: 'Link it', text: 'The link is saved for the team. An initiative can have several campaigns.' },
    { page: 'initiatives', at: '#hub [data-act="hubcopy"]', title: 'Link back', text: 'Copy the link to this initiative and paste it into the campaign description in Campaign Hub.' },
  ] },
  { id: 'whats-due', group: 'Plan', title: 'How to see what is due', intro: 'Spend, content and martech by period.', steps: [
    { page: 'calendar', at: ['.toolbar .seg', '.fold'], title: 'Choose week, month or quarter', text: 'This sets the size of each column in the table.' },
    { page: 'calendar', at: '#cal', title: 'Click a period', text: 'Each column shows the spend and work due. Click one to see its details below.' },
    { page: 'calendar', at: '#next', title: 'See what is coming up', text: 'Up next lists the work due soon, so you can catch late items early.' },
  ] },
  { id: 'content-calendar', group: 'Content', title: 'How to plan posts on the content calendar', intro: 'See what each brand posts, and move or change it.', steps: [
    { page: 'content', at: '#views', title: 'Choose month, week or list', text: 'Month shows the whole plan. List shows start dates, creatives and owners.' },
    { page: 'content', at: ['#filters', '.fold'], title: 'Narrow it down', text: 'Filter by brand, USP, channel or status.', tip: 'Choose Late or No creative yet once a week to see what needs work.' },
    { page: 'content', at: '#cal', title: 'Open or move a post', text: 'Click a post to see or change it. Editors can drag it to another day, and its start date moves with it.' },
    { page: 'content', at: '#load', title: 'Load your workbook', text: 'Fill the calendar from Excel. You see what is new or changed before anything is saved.', tip: 'After loading, change posts here. Loading an older file again puts its values back.', need: 'edit' },
  ] },
  { id: 'post-creative', group: 'Content', title: 'How to add a creative and set up its placement', need: 'edit', intro: 'From a finished file to a tracked placement.', steps: [
    { page: 'content', at: ['#cal .post', '#cal'], title: 'Open the post', text: 'Click the post, then Upload creative. Images, videos and PDFs up to 60 MB.', tip: 'Uploading again makes a new version, so results of the two stay apart.' },
    { page: 'creatives', at: ['#body .card::Creatives from the content calendar', '#body'], title: 'Set up the placement', text: 'Every uploaded creative is listed here. Press Set up for each channel it runs on.' },
    { page: 'creatives', at: '#body', title: 'Add the results', text: 'The creative, dates and message are filled in. Add the territory, placement, spend and delivery each week it runs.' },
  ] },
  { id: 'audience', group: 'Plan', title: 'How to use audience insights for targeting and budgets', intro: 'See who becomes a customer, where they are and who passes credit.', steps: [
    { page: 'audience', at: '#filters', title: 'Choose the brand and dates', text: 'Wetility and Versofy attract different people, so look at one brand at a time.', tip: 'A short period has few signed customers, and recent leads have had less time to sign. Use the whole period for decisions.' },
    { page: 'audience', at: '#tabs', title: 'Start with the summary', text: 'Summary says what to do. The other tabs show the figures behind it: age, area, credit and positioning. An audience with its own guide, such as over-55s, has its own tab with channels, messages and tone.' },
    { page: 'audience', at: ['#view', '#main'], title: 'Compare spend with results', text: 'On Age and Area, a group with a longer results bar than spend bar gives back more than its share.', tip: 'A gap is a reason to test, not proof. Move a small part of the budget first, then check signed customers.' },
    { page: 'audience', at: ['#tabs [data-t="area"]', '#tabs'], title: 'See where suitable homes are', text: 'Area also shows owned homes from the census beside your spend and results, by province and municipality. Below that are the languages people speak, to help you choose which ad languages to test.', tip: 'Homes show where people could have solar, not who can pay. Check signing and credit in an area before adding budget.' },
    { page: 'audience', at: '#load', title: 'Load newer figures', text: 'Load the insights workbook. You see what it holds before anything is saved, and sheets that are not in the file stay as they are.', need: 'edit' },
  ] },
  { id: 'budget-check', group: 'Plan', title: 'How to compare budget with spend', intro: 'See what is planned, spent and left.', steps: [
    { page: 'budgets', at: ['#yr', '.fold'], title: 'Choose the year', text: 'Switch between fiscal and calendar years with the box beside it.' },
    { page: 'budgets', at: '#budgets h3::Budget vs actuals', title: 'Budget against actuals', text: 'Click an initiative in this table to open its detail. Only months with actual spend are compared.', tip: 'Spend under budget is not always good news. Check whether the activity ran and whether the invoice has arrived.' },
    { page: 'budgets', at: '#budgets h3::Budget caps', title: 'Quarterly caps', text: 'The most each brand may spend per fiscal quarter.' },
  ] },
  { id: 'media-plan', group: 'Plan', title: 'How to build a media plan', need: 'edit', intro: 'Choose areas, pick media and add costs.', steps: [
    { page: 'media', at: ['#plan', '#newplan'], title: 'Choose a plan', text: 'Pick an existing plan here, or press New media plan to start another.' },
    { page: 'media', at: '#pinit', title: 'Link it to an initiative', text: 'Linking lets the planner compare the media cost with that initiative\'s budget.' },
    { page: 'media', at: '#tabs [data-t="areas"]', open: true, title: '1. Areas', text: 'Tick the places you want to reach.' },
    { page: 'media', at: '#tabs [data-t="media"]', open: true, title: '2. Media', text: 'Stations, sites and platforms you can choose from. Press Add to plan on the ones you want.' },
    { page: 'media', at: '#tabs [data-t="plan"]', open: true, title: '3. Plan and costs', text: 'Enter the monthly cost for each line. The comparison with the initiative\'s budget is below.' },
  ] },
  { id: 'supplier', group: 'Plan', title: 'How to add a supplier or partner', need: 'edit', intro: 'Record who does what.', steps: [
    { page: 'partners', at: '#partners summary::Add supplier or partner', title: 'Open the form', text: 'Click here if the form is closed.' },
    { page: 'partners', at: ['#p-name', '#partners summary::Add supplier or partner'], title: 'Fill in the details', text: 'Enter the name, type, what they do and the brand they work for.' },
    { page: 'partners', at: ['#partners [data-padd]', '#partners summary::Add supplier or partner'], act: true, filled: '#p-name', title: 'Add them', text: 'They appear in the list and can be chosen in initiatives.' },
  ] },
  { id: 'content', group: 'Content', title: 'How to add content to the library', need: 'edit', intro: 'Keep a record of each asset and where it is stored.', steps: [
    { page: 'library', at: '#lib-ninit', title: 'Choose the initiative first', text: 'New items are linked to the initiative chosen here.' },
    { page: 'library', at: ['#library .btnlike::Add files', '[data-act="libnew"]'], title: 'Add files, or an item without one', text: 'Add files to list them here, or use the button beside it for an asset that is still being made.' },
    { page: 'library', at: ['#library [data-li="url"]', '#library'], title: 'Paste the link', text: 'Add the SharePoint or Drive link so others can open the file, and set its status.' },
  ] },

  { id: 'creative', group: 'Content', title: 'How to record a creative placement', need: 'edit', intro: 'Log where a creative ran and what it delivered.', steps: [
    { page: 'creatives', at: '#body button::Add placement', open: true, done: '#recordForm', title: 'Add a placement', text: 'One record covers one creative, in one area, for one week.' },
    { page: 'creatives', at: '#recordForm [name="week"]', title: 'Fill in the required fields', text: 'Fields with * are required. The list at the top shows what is still missing.' },
    { page: 'creatives', at: '#recordForm [name="creative"]', title: 'Reuse the same creative ID', text: 'Use one ID for the same creative on every channel, so its results can be compared.', tip: 'Change the version, not the ID, when the message or format changes.' },
    { page: 'creatives', at: '#recordForm button::Save placement', act: true, title: 'Save it', text: 'It is saved for the whole team. Press Cancel instead if you are only looking.' },
  ] },
  { id: 'actuals', group: 'Results', title: 'How to bring in actual spend and leads', need: 'money', intro: 'Load the finance and CRM workbooks.', steps: [
    { page: 'actuals', at: '#actuals [data-afrom]', title: 'Set the first month', text: 'Earlier months in the files are left alone.' },
    { page: 'actuals', at: '#act-sf', title: 'Load spend from finance', text: 'Choose the Marketing Spend Transactions workbook.' },
    { page: 'actuals', at: '#act-lf', title: 'Load leads from the CRM', text: 'Choose the Lead Data Processed workbook.' },
    { page: 'actuals', at: '#actuals', title: 'Match, then save', text: 'After reading a file, the page shows how its lines match your initiatives. Check that before saving.' },
  ] },
  { id: 'close-month', group: 'Results', title: 'How to close a month', need: 'money', intro: 'Check, approve and publish one month of figures.', steps: [
    { page: 'close', at: '#cl-m', title: 'Pick the month', text: 'Close one month at a time, once it is over.' },
    { page: 'close', at: '#close [data-cstep="data"]', open: true, title: 'Check the data is in', text: 'Missing or late files are listed here. They are never counted as zero.' },
    { page: 'close', at: '#close [data-cstep="map"]', open: true, title: 'Review the matching', text: 'Make sure spend is linked to the right initiatives.' },
    { page: 'close', at: '#close [data-cstep="rec"]', open: true, title: 'Reconcile', text: 'Compare planned with actual and look into the big differences.' },
    { page: 'close', at: '#close .clpanel::Exceptions', title: 'Clear the exceptions', text: 'Fix each blocking item, or accept it with a reason, before sending for review.', tip: 'Accept an item only when you can explain it. The reason stays in the record.' },
    { page: 'close', at: '#close [data-cstep="review"]', open: true, title: 'Send for review', text: 'An Admin or Finance editor approves, but never a close they prepared.' },
    { page: 'close', at: '#close [data-cstep="pub"]', open: true, title: 'Publish and export', text: 'Download the summary here. Approved figures stay frozen.' },
  ] },
  { id: 'report', group: 'Results', title: 'How to download a report', intro: 'For finance, the project team or executives.', steps: [
    { page: 'reports', at: '#reports [data-rk="budget"]', title: 'Choose the report', text: 'Budget, performance, the finance pack or the executive presentation.' },
    { page: 'reports', at: ['#r-m', '#reports'], title: 'Choose the month', text: 'The report below updates straight away.' },
    { page: 'reports', at: ['#reports [data-act="rprint"]', '#reports'], title: 'Print or download', text: 'Save it as a PDF, or use the button beside it for Excel.' },
  ] },
  { id: 'product-results', group: 'Results', title: 'How to compare a product plan with results', intro: 'Freeze the forecast, then enter what happened.', steps: [
    { page: 'tracking', at: '#body button::baseline', title: 'Save the baseline', text: 'This freezes the forecast, so later edits do not change what you compare against. Release baseline undoes it.', tip: 'Save it before the month starts. A forecast saved afterwards proves nothing.' },
    { page: 'tracking', at: ['#body [aria-label="Media spent (R)"]', '#body'], title: 'Enter the actual results', text: 'Once a baseline is saved, each product has boxes for spend, responses and completed outcomes.' },
    { page: 'tracking', at: ['#body button::Refresh results', '#body'], title: 'Refresh the results', text: 'The page then shows the gap between plan and actual. Save a backup if you want to keep it.' },
  ] },

  { id: 'load-files', group: 'Data', title: 'How to load prepared files', need: 'edit', intro: 'Calendars, insights, plan data and weekly reports, all in one place.', steps: [
    { page: 'load', at: '.pick', title: 'Choose your files', text: 'Pick several at once, in any order. The planner works out what each one is and loads them in the right order.' },
    { page: 'load', at: ['#files', '#drop'], title: 'Check what would change', text: 'Each file says what is new and what would be updated. Untick any you do not want. Nothing is saved yet.', tip: 'A file that was loaded before is not ticked. Loading it again puts its values back over later changes.' },
    { page: 'load', at: ['#go', '#drop'], title: 'Load them', text: 'The ticked files are saved for the whole team. Only an admin can load plan data.' },
    { page: 'load', at: '#past', title: 'See what is in already', text: 'Every loaded file is listed here, with who loaded it and when.' },
  ] },
  { id: 'load-data', group: 'Data', title: 'How to load data from your other systems', need: 'edit', intro: 'Weekly totals from Freshsales, Zuper, Windsor.ai, Amplitude and respond.io.', steps: [
    { page: 'connectors', at: '#body .weekPick', title: 'Choose the week', text: 'Pick the Monday of a week that has finished.' },
    { page: 'connectors', at: ['#body .card::Freshsales', '#body'], title: 'Check each source', text: 'Each card shows whether the source is connected and its latest totals. Only an admin can pull data.' },
    { page: 'connectors', at: ['#body .upload', '#body'], title: 'Or load a file', text: 'If a source is not connected yet, load a reports file here instead.' },
    { page: 'mix', at: '#body button::Add market result', title: 'Use it in the mix data', text: 'Verified weekly outcomes are kept here, ready for the model.' },
  ] },
  { id: 'mix-model', group: 'Decide what to fund', title: 'How to test a different channel mix', intro: 'Try the marketing mix model on made-up data.', steps: [
    { page: 'analysis', at: ['#body button::Try 120-week example', '#body button::Use shared records'], act: true, done: '#body [name="budget"]', title: 'Load the example', text: 'Real analysis needs at least 104 weeks of data, so start with this made-up example. Nothing is saved.' },
    { page: 'analysis', at: '#body [name="budget"]', title: 'Set a budget to test', text: 'Enter four weeks of spend, and the most any channel may change.' },
    { page: 'analysis', at: '#body button::Optimise all channels', act: true, title: 'Find a better split', text: 'The model compares the current split with its suggestion.' },
    { page: 'analysis', at: '#body .card::How well did the model predict', title: 'Check how far to trust it', text: 'This compares its predictions with weeks it had not seen.', tip: 'The model finds patterns, not proof. Confirm any big change with a small test first.' },
  ] },

  { id: 'add-person', group: 'Admin', title: 'How to give someone access', need: 'admin', intro: 'Add a person and choose what they can do.', steps: [
    { page: 'people', at: '#a-email', title: 'Enter their email and name', text: 'They use this email to sign in.' },
    { page: 'people', at: '#a-role', title: 'Choose their access', text: 'View only can look but not save. Finance editors can change budgets and actuals. Admins can also manage people.' },
    { page: 'people', at: '#add button.primary', act: true, title: 'Add them', text: 'You get a link to send them. It works once, for 7 days. The planner does not send emails.' },
  ] },
  { id: 'undo-change', group: 'Admin', title: 'How to look back or undo a change', need: 'admin', intro: 'Every saved change is kept.', steps: [
    { page: 'history', at: '#d', title: 'See an earlier version', text: 'Choose a date and time, then Show plans then.' },
    { page: 'history', at: 'main h2::Recent changes', title: 'Find the change', text: 'Each change shows who made it and when. You see a preview and give a reason before anything is restored.' },
  ] },
];

// Words the planner uses that are easy to misread. Shown and searched in the Help panel.
const TERMS = [
  ['Companion', 'Reviews the plans by itself, points out errors, gaps and improvements, and helps people agree. It never changes a plan.'],
  ['Weakest corner', 'Traffic is what a lead costs, conversion is how many leads buy, economics is what a sale earns against what it costs. The corner furthest below plan is the one to fix first.'],
  ['SQL', 'Sales qualified lead: someone whose credit score is high enough to be offered a plan.'],
  ['Initiative', 'A launch or an always-on programme, with its own budget, target and dates.'],
  ['Budget option', 'A version of the budget, such as Base or Stretch. Totals use the option chosen on each initiative.'],
  ['Gate', 'A review date with results that must be met before more money is spent.'],
  ['Reserved, or committed non-media', 'Money already promised to things other than media. The portfolio does not spend it.'],
  ['Net contribution', 'Expected 12-month value minus product and marketing costs. Below zero means the plan does not pay for itself.'],
  ['Incremental', 'Sales that would not have happened without the campaign. Always lower than total sales.'],
  ['Cost per response', 'What you pay for one reply or lead, before checking whether it is a good one.'],
  ['Scenario', 'A saved proposal the team can open. It never changes the budget.'],
  ['Baseline', 'A frozen forecast, kept so you can compare it with what happened.'],
  ['Illustrative', 'Uses example numbers. Fine for learning, not for a decision.'],
  ['Status: Delivery capacity', 'The product has sold all its delivery slots. More budget will not help until there are more slots.'],
  ['Status: Market limit', 'There are no more eligible customers to reach.'],
  ['Status: Channel limit', 'Every channel is at its maximum. Add a channel or raise a limit you can defend.'],
  ['Status: Check channels', 'No channel makes money at these costs. Review the cost and conversion rates.'],
  ['Status: Lower priority', 'Other products earn more from the same money, so this one gets none.'],
  ['Marketing mix modelling', 'Uses past weekly data to estimate what each channel adds. It needs at least 104 weeks.'],
];

// What one person can use: guides and steps their access allows, without the access names.
const allowed = (need, role) => !need || NEED[need].includes(role);
const guidesFor = role => GUIDES.filter(g => allowed(g.need, role)).map(({ need, ...g }) => ({ ...g, steps: g.steps.filter(s => allowed(s.need, role)).map(({ need: n, ...s }) => s) }));
module.exports = { GUIDES, TERMS, NEED, guidesFor };
