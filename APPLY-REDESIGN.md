# Interior redesign

From the project root:

    unzip -o ~/Downloads/interior-redesign-update.zip
    cd frontend
    npm run build
    cd ..
    git add -A
    git commit -m "Redesign the signed-in screens: field gauges, farmer phone, market board, new shell"
    git tag week-11b

Then run the app and sign in as each account. If the page does not change, stop the dev server (Ctrl+C) and run `npm run dev` again, because the colour settings live in `tailwind.config.js`.
Nothing in the backend changes.
