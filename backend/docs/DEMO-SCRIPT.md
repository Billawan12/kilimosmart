# Five-minute demonstration

Reset first: `python -m scripts.seed_data` on a fresh database (this also sets up a shared station, a farmer who gets calls, and farmers on the weekly price text), then `python -m scripts.demo_fill` to add the synthetic demonstration records. Do not reseed a database that already holds the demo records. For repeated drills on the same node set `ALERT_COOLDOWN_HOURS=0` in `.env`. Run the API and the front end. Every demo account uses the password in `SEED_PASSWORD`. Use the log SMS provider so no real text is sent.

Accounts: `operator.juba@kilimosmart.example` (operator), `buyer1@kilimosmart.example` (buyer), `admin@kilimosmart.example` (administrator).

| Time | Show | Say | Objective |
|---|---|---|---|
| 0:00 | Operator, Overview | Two counties, two crops, a simulated field network. Farmers never sign in; they get texts. | SO4 |
| 0:30 | Field nodes: Run a drill, dry spell, on the sorghum node | One reading goes through validation and the rule engine. Read the queued text. | SO1, SO2 |
| 1:15 | SMS log | The message, recipient, status and provider id are stored. | SO3 |
| 1:30 | Same drill: point out that the node also covers a second farmer, and that one of them is on the call list | A shared station alerts two farmers. A farmer who cannot read gets a task on the Call list instead of a text. | Ext |
| 2:00 | Call list | The operator phones and marks it done. | Ext |
| 2:15 | Field reports: Record a report, dry, with a moisture number | A farmer's own report is compared with the nearest node reading. It never triggers an alert. | Ext |
| 2:45 | Alert rules | Each limit can show who checked it and the source. Here the sources are blank on purpose: they need real figures. | SO2 |
| 3:15 | Lots, then switch to the buyer and reserve part of a lot, then back to the operator and confirm | A reservation lapses after 48 hours if no one answers. No money moves. | SO4 |
| 4:00 | Reports: response rate, delivery and cost | What farmers answered and what the gateway reported. Empty fields say "not reported", never a guess. | SO3 |
| 4:20 | Language: switch to Arabic | The screens and the texts are in Modern Standard Arabic; a native speaker still needs to review them. | Ext |
| 4:40 | Run `python -m scripts.run_scenarios` | Nineteen checks, all passing, written to a report file. | SO1 to SO5 |

If time is short, cut the Arabic and the call list. Do not skip the drill or the SMS log: they carry SO1 to SO3.
