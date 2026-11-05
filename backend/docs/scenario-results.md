# Scenario results

Generated 2026-11-05T13:32:41Z on a fresh, seeded, throw-away database.
Timings are in-process (no network), so they measure the software only.

**19 of 19 checks passed.**

| Objective | Scenario | Expected | Observed | Result |
|---|---|---|---|---|
| SO1 | 60 valid readings | all answered 201 | 60 of 60 answered 201 | PASS |
| SO1 | Ingest speed (in-process) | median under 200 ms | median 2.5 ms, 95th percentile 2.7 ms | PASS |
| SO1 | Bad requests refused | 422, 401, 401, 401 | 422, 401, 401, 401 | PASS |
| SO1 | Refusals are logged | 4 rows in ingest_rejections | 4 rows | PASS |
| SO2 | Juba sorghum dry-down | one moisture text when moisture falls below 20%, then none (24-hour cooldown) | 1 text(s) | PASS |
| SO2 | Text matches the rule table | KILIMOSMART: Soil moisture low (19.5%). Irrigate or mulch if water is available. Reply not required. | KILIMOSMART: Soil moisture low (19.5%). Irrigate or mulch if water is available. Reply not required. | PASS |
| SO3 | Every alert has an SMS row | 1 messages sent = 1 rows | 1 rows; the admin log lists 1 | PASS |
| SO2 | Same input, same output | a Bor sorghum node at 19.5% gets exactly the same text | KILIMOSMART: Soil moisture low (19.5%). Irrigate or mulch if water is available. Reply not required. | PASS |
| SO2 | Bor groundnut heat spike (41 °C) | one high-temperature text | 1 text(s): KILIMOSMART: High temperature (41.0C). Water early or late in the day and shade seedlings if you can. Reply not required. | PASS |
| SO4 | Operator posts a listing | 201 Created | 201 | PASS |
| SO4 | Buyer filters by county and crop | the new listing appears | 2 listing(s), newest 1500.0 kg | PASS |
| SO4 | Buyer sees no farmer details | no farmer id, name or phone in the response | none found | PASS |
| SO4 | Buyer cannot read rules or farmers | 403, 403 | 403, 403 | PASS |
| SO5 | Foreign keys enforced | a farmer in a missing cooperative is refused | refused | PASS |
| SO5 | Passwords stored as bcrypt | every hash starts with $2 | 5 of 5 | PASS |
| SO5 | Hashes never returned | no password_hash in any account response | none found | PASS |
| SO5 | Schema size | 36 tables created | 36 tables | PASS |
| Ext | Field report compared with node | difference recorded against the nearest node reading | 1 compared, mean difference 3.0 | PASS |
| Ext | Lot and reservation | reservation holds 500 kg; remaining drops by 500 | 201; remaining 5200 of 5700 kg | PASS |
