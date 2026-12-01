# docs-review

See README.md for what this is and how the pieces fit. If you're an agent asked to act on review comments for some docs site, read "For agents: acting on feedback" in README.md; you don't need this repo's code for that.

- `server/` and `widget/` are separate Bun projects with their own lockfiles. They're built and deployed separately: the server as a Docker image (context `server/`), the widget as static files on GitHub Pages. Lint forbids imports between them.
- `server/src/schema.ts` is the Grist layout. When it changes, update the README's table section and keep `setup-grist.ts` creating whatever is missing (never deleting).
- The widget must stay a classic script that works with `<script async>`. The e2e test "leaves the host page alone" enforces its contract with host pages: no globals, and no DOM changes beyond the `<docs-review>` element, the highlight `<style>` and the open state on `<html>`. `review.js` has a gzip size budget in CI.

## Checks

CI runs all of these on every PR; run the ones for what you touched before pushing.

```sh
bun install && bun run lint            # Biome lint + format check, whole repo (`bun run fix` to apply fixes)
cd server && bunx tsc --noEmit && bun test     # needs local Grist, see README
cd widget && bunx tsc --noEmit && bun test src && bun run build
cd e2e && bunx tsc --noEmit && PATH="$PWD/node_modules/.bin:$PATH" bunx playwright test   # after widget, sign-in or API changes
```

Don't loosen a lint rule, a tsconfig flag or the size budget to get a change through; fix the code. If you keep hitting the same mistake, prefer adding a check (a lint rule in `biome.json`, a test) over adding a line to this file.
