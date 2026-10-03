# Git workflow

The aim is a visible record of progress that matches the weekly logbook.

## Commits

- Commit at least once per working session, and always before logbook meetings.
- Message format: `type(area): what changed`. Types: `feat`, `fix`, `docs`, `test`, `chore`.
  Examples: `feat(backend): add telemetry ingest endpoint`, `docs: draft chapter 2`.
- Keep each commit to one idea. Run `pytest` before committing back-end changes.

## Branches

Work on `main` while you are the only developer. For anything risky, use a branch (`git switch -c feat/rule-engine`) and merge when it works.

## Weekly tags

At the end of each rubric week, tag the commit so the supervisor can open that exact state:

```bash
git tag -a week-02 -m "Weeks 1-2: Chapter 1, schema, interface shell"
git push origin --tags
```

## Never commit

`.env` files, `*.db` databases, `node_modules`, `.venv`, passwords or tokens. `.gitignore` covers these. If a secret is committed by mistake, change it immediately, because deleting the file later does not remove it from history.
