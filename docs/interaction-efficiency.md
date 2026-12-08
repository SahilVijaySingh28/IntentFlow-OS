# Interaction efficiency

The default command uses three meaningful actions for a safe task. Open Ask IntentFlow, enter the objective, and submit. Step 12 required a separate execution action for the same task.

## Chrome benchmark

One authenticated Chrome trial per path. The first, second, and fourth scenarios started on an authenticated Dashboard without the target view active. For comparison, both paths started with the same three products selected. The stock paths started with the same disposable product open in Inventory. Benchmark setup and login were excluded.

Each click, control selection, text entry, submission, and approval counted as one interaction. Time ran from the first measured action until the target UI loaded and, where applicable, the PDF or refreshed stock was observed. The intent report and stock runs also waited for workflow verification. Counts apply to these paths and timings reflect the test environment. Four scenarios used the configured demonstration database. Stock used loopback MongoDB with a disposable fixture.

| Scenario | Manual actions | Intent actions | Intent change | Manual ms | Intent ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Failed orders, last seven days | 3 | 3 | 0 | 368 | 2,498 |
| Inventory requiring restocking | 2 | 3 | +1 | 263 | 2,219 |
| Compare three selected products | 1 | 3 | +2 | 265 | 1,914 |
| Analyze failed orders and download PDF | 5 | 3 | −2 | 982 | 3,665 |
| Authorized stock increase | 4 | 5 | +1 | 139 | 428 |

The manual report path selected the dashboard period, observed the failure analysis, opened Reports, set the reporting period, generated the report, and downloaded it. The analysis observation itself was passive. The manual stock path opened Update stock, entered a quantity, entered the required reason, and confirmed. The intent path opened the palette, entered the objective, submitted, approved the exact preview, and executed the approved change.

In these trials, intent saved two recorded interactions on the compound report workflow. The direct UI finished faster in all five trials. Timings from a single Chrome run are descriptive.

## Step 14 repeat trials

The final production build was measured in Chrome with a local Express API and disposable MongoDB fixtures. Each trial started on Dashboard. The order task ended when the filtered workspace loaded, and the report task ended after a verified PDF was available. Intent trials waited for the persisted workflow acknowledgment. Login and setup were excluded. Three trials per path were run in alternating order.

| Scenario | Manual interactions | Intent interactions | Manual median and range | Intent median and range |
| --- | ---: | ---: | ---: | ---: |
| Failed orders, last seven days | 3 | 3 | 113 ms (109–122) | 222 ms (213–223) |
| Analyze failed orders and download PDF | 5 | 3 | 261 ms (249–297) | 266 ms (260–297) |

The report path again used 40% fewer recorded interactions. These timings reflect the loopback environment and include the application’s verification work.

## Planner optimization

The authenticated failed-order PDF workflow reused its verified failure analysis for report creation. Persisted metrics showed five candidate actions and four scheduled actions, a 20% action reduction. The estimated cost fell from 12 to 9, a 25% reduction. The removed action was a second `orders.analyzeFailures` read. Four actions completed and the persisted workflow duration was 3,593 ms. Workflow Details displays measured durations and count/cost calculations separately. Candidate counts reflect the chosen plan plus actual reused prerequisites. The planner evaluates bounded alternatives using registered costs.

## Browser verification

| Scenario | Observed result |
| --- | --- |
| Failed orders | Orders opened with the failed filter and showed 40 matches. |
| Failed orders from the last seven days | Orders applied `last_7_days` and verified a zero-match result for the demo window anchored on December 7. |
| Restocking | Inventory applied `reorder_needed` and showed 15 matches. |
| Product comparison | The comparison displayed all three selected products. |
| Actual order | The drawer opened and verified demo order `IFO-000028`. |
| Dashboard highlighting | The Sales Trend section was highlighted and the browser acknowledged it. |
| Failed-order PDF | The persisted report opened and Chrome emitted a valid 5,823-byte PDF. Reload restored the report detail and completed status. |
| Clarification and stale preview | A SKU answer continued the same workflow. After a fixture change, the stock preview refreshed from 21 to 31 and required a fresh approval. One workflow write was verified. |
| Temporary backend read | A controlled, isolated network timeout produced one retry and successful verification on attempt two. |
| Browser failure and refresh | A controlled request failure produced a recoverable workflow. After reload, resume preserved the backend result and verified the reopened product detail. |
| Employee denial and account switch | The employee saw the missing stock-update permission. The manager's workflow was absent from the employee session, and fixture stock was unchanged by the denied attempt. |
| Timeline and Action History | Chrome rendered the plan dependency graph and the workflow’s first 20 persisted audit rows. |

The stock and fault-injection scenarios used a local disposable database. The Atlas seed was preserved. Report verification created authorized report snapshots.

## Step 16 compound measurements

Both methods began on the default Analytics workspace after authentication. The manual path selected the type and filters, ran the investigation, generated the PDF report, opened it, and downloaded it. The intent path opened the command palette, entered the objective and chose Run objective. The timing ended at download capture, after the reports had been persisted. The served production build used a loopback proxy and disposable MongoDB fixtures.

| Equivalent outcome | Manual interactions | Intent interactions | Manual elapsed trials | Intent elapsed trials |
| --- | ---: | ---: | --- | --- |
| Last-month insufficient-stock failures, affected customers and associated products currently requiring restocking, with PDF | 8 | 3 | 475 ms, 303 ms | 521 ms, 437 ms |
| This month's sales and order failures compared with last month, with PDF | 7 | 3 | 348 ms, 311 ms | 388 ms, 385 ms |

For each scenario, the recorded manual and intent report queries, metrics, and tables were identical on the static fixture. The intent runs used fewer interactions. The manual median was faster for both trials. The timings are local observations and include browser automation and download overhead.

| Plan | Candidate actions | Scheduled actions | Actual reused facts | Estimated cost before → after |
| --- | ---: | ---: | ---: | ---: |
| Failure and inventory report | 6 | 5 | 1 | 17 → 12 |
| Business period comparison report | 6 | 5 | 1 | 15 → 11 |

The shared planner reused the separately requested investigation for report generation. The five scheduled actions were one analysis, presentation of the investigation, report generation, report presentation, and download. The recorded costs are planner estimates. [Step 16 verification](step-16-verification.md)

A repeat after adjusting the PDF labels produced the same interaction and plan counts. The failure and inventory report measured 480 ms and 380 ms manually and 519 ms and 419 ms by intent. The period comparison measured 334 ms and 361 ms manually and 469 ms and 418 ms by intent.
# Step 18 measurement note

An isolated fixture observed two independent backend reads active concurrently; a separate process-cap fixture observed six. No sequential-versus-concurrent wall-clock benchmark has been recorded for a representative business workflow, so the earlier manual-versus-intent interaction and latency measurements remain the applicable comparison. No general speedup is claimed.
