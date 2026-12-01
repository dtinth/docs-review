# docs-review

See README.md for what this is and how the pieces fit. If you're an agent asked to act on review comments for some docs site, read "For agents: acting on feedback" in README.md; you don't need this repo's code for that.

- `server/` and `widget/` are separate Bun projects with their own lockfiles. They're built and deployed separately: the server as a Docker image (context `server/`), the widget as static files on GitHub Pages.
- `server/src/schema.ts` is the Grist layout. When it changes, update the README's table section and keep `setup-grist.ts` creating whatever is missing (never deleting).
- Tests: `bun test` in `server/` needs a local Grist (`docker run -d -p 8484:8484 -e GRIST_IN_SERVICE=true gristlabs/grist`). `e2e/` runs the full sign-in-and-comment flow with the Firebase Auth emulator; run it after changing the widget, the sign-in flow or the API.
- The widget must stay a classic script that works with `<script async>`, with no globals besides the `<docs-review>` element, and must not modify the page's DOM beyond that element and the one highlight `<style>`.
