# Weeks 10-11: System Reports

From the project root (the folder that has `backend` and `frontend`):

    unzip -o weeks10-11-reports-update.zip
    cd backend && source .venv/bin/activate && pytest -q      # expect 337 passed
    cd ../frontend && npm run build                           # expect "built"

Then run the app and open Reports in the sidebar (operator or admin).

    git add -A && git commit -m "Weeks 10-11: system reports (summary, CSV export, Reports page)"
    git tag week-11
