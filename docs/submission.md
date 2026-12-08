# Submission description

**IntentFlow OS** · Think it. Say it. Execute it.

**Spectov Hackathon 2026** · Web Development · **SNH-WD-05 WebIntentOS**

Business tasks often require people to find the right pages, apply filters, and carry results into another workspace. IntentFlow OS lets a user describe the objective in the same application they use for conventional work.

A deterministic parser handles supported requests, with Gemini available as a structured fallback. The planner resolves typed goals through a trusted action registry, shares compatible prerequisites, and checks the current user’s permissions. Workflows call real backend services and send registered browser commands to open pages, apply filters, display records, and export reports. Sensitive changes require a version-bound confirmation. The app verifies backend and browser state, records the result, and persists Action History. Clarification, bounded retries, stale-review renewal, and uncertain-write inspection handle common interruptions.

In the measured failed-order PDF scenario, the intent workflow took three user interactions versus five manually, a 40% reduction in that trial. The planner separately reduced five candidate actions to four by reusing the failed-order analysis. The demo uses synthetic orders, inventory, and evaluation accounts.

**Repository** · [IntentFlow OS on GitHub](https://github.com/SahilVijaySingh28/IntentFlow-OS)

**Live application** · Add the verified Vercel HTTPS URL after release and hosted smoke tests.

**Judge access** · Supply manager and employee credentials through the private submission channel.

**Current status** · Local release candidate only. The public frontend, backend URL, and official submission are unverified. The latest automated checks and limits are in [Step 19 verification](step-19-verification.md).

## Demonstration video outline

1. Show the Dashboard and Ask IntentFlow's permission-aware examples.
2. Run `Show all failed orders` and show the actual Orders filter and persisted workflow.
3. Run `Analyze failed orders and generate a PDF report`, then inspect its verified steps, report and Action History.
4. Select products in Inventory and run `Compare these selected products`.
5. On a designated disposable product, preview a conditional stock update, show the server approval and resulting record version. On a shared database, reject the preview instead of changing stock.
6. Sign in as employee, show an unauthorized update denial, and finish with the architecture and measured interaction counts.

Use the actual displayed counts and downloaded artifacts. The older screenshots in `docs/screenshots/` document prior authenticated runs; capture fresh images after the final hosted smoke test.
