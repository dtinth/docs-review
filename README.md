# docs-review

Highlight-and-comment review for documentation sites, like suggestions in Google Docs. Add one script tag to any site generator's output; reviewers sign in with Google, select text, and leave comments or suggested edits. Everything is stored in a Grist document, so people and coding agents can work through the feedback right there.

- **widget/**: `review.js` (the toolbar and panel) and `signin.html` (the sign-in popup). Static files, deployed to GitHub Pages at <https://dtinth.github.io/docs-review/>.
- **server/**: a small stateless API (Bun + Hono) in front of Grist. Published as `ghcr.io/dtinth/docs-review-server`.

## Adding it to a site

```html
<meta name="docs-review:page" content="getting-started" />
<meta name="docs-review:context" content="pr-8" />
<meta name="docs-review:commit" content="0123abc" />
<script async src="https://dtinth.github.io/docs-review/review.js" data-project="my-project" data-api="https://docs-review.dt.in.th"></script>
```

- `data-project`: the project id in Grist. `data-api`: the API server. Optional `data-color-scheme="dark"` or `"light"` fixes the panel's colours to match the site; by default it follows the reader's OS setting.
- `docs-review:page`: a stable id for the page, so comments follow it across URLs (previews, trailing slashes, `index.html`). Defaults to the URL path.
- `docs-review:context`: which build this is, e.g. `prod` or `pr-8`. Comments started on any build show on every build of the same page; the context records where each was made and helps match reworded text (see [Anchors](#anchors)). Optional.
- `docs-review:commit`: the source commit of this build. Optional, but it tells agents which version of the text a comment was about.
- Comments can be made on text inside `[data-docs-review-root]`, else `<main>`, else `<body>`.

A "💬 Review" button appears in the bottom-right corner. Opening the panel sets `data-docs-review="open"` and the CSS variable `--docs-review-width` on `<html>`, so the site can make room for it:

```css
@media (min-width: 768px) {
  html[data-docs-review="open"] body {
    margin-right: var(--docs-review-width);
  }
}
```

Below 768px wide, the panel is a bottom sheet over the lower part of the page instead.

The panel lives in a shadow root, so the site's CSS doesn't affect it. Highlights use the [CSS Custom Highlight API](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API), so the page's DOM is never modified; the only thing added to the page is one `<style>` with the `::highlight()` rules.

## Grist document

One Grist document holds every project. Create the tables with:

```sh
cd server
GRIST_DOC_URL=https://grist.example.com/api/docs/<docId> GRIST_API_KEY=<key> bun src/setup-grist.ts
```

| Table        | Columns                                                                                                                                                                                                                                               |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Projects** | `Project` (id used in `data-project`), `Origins` (sites allowed to embed the widget, one per line, e.g. `https://docs.dt.in.th`; one `*` in the host matches within a single DNS label, for per-PR preview hosts like `https://mysite--pr-*.web.app`) |
| **Members**  | `Project` (a project id, or `*` for all projects), `Email` (Google account allowed to review)                                                                                                                                                         |
| **Threads**  | `Project`, `Page`, `Context`, `Commit`, `Url`, `Status` (`open`/`resolved`), `Suggestion` (replacement text, empty for plain comments), `CreatedBy`, `CreatedAt`                                                                                      |
| **Anchors**  | `Thread` → Threads, `Context`, `Quote`, `Prefix`, `Suffix`, `Commit`, `CreatedBy`, `CreatedAt`                                                                                                                                                        |
| **Messages** | `Thread` → Threads, `Author` (email, or e.g. `agent:claude`), `AuthorName`, `Body`, `CreatedAt`                                                                                                                                                       |

Reading also requires sign-in; only people listed in **Members** can see or write comments.

### For agents: acting on feedback

Agents work on the Grist tables directly (with grist-kit or the REST API):

- **Find feedback**: open threads are `Threads` rows with `Project = <project>` and `Status = open`. The commented text is the thread's first `Anchors` row (`Quote`, with `Prefix`/`Suffix` around it); a suggested edit is in `Threads.Suggestion`. `Url`, `Page` and `Commit` say where the reviewer saw it. Discussion is in `Messages`, ordered by row id.
- **Find the source**: search the repo for the quoted text. A suggestion means: replace `Quote` with `Suggestion`.
- **Reply**: add a `Messages` row with `Thread`, `Author` like `agent:claude`, `AuthorName` like `Claude`, `Body`, and `CreatedAt` (Unix seconds).
- **Resolve**: set `Threads.Status` to `resolved` once the change has landed. Reviewers can reopen.
- <a id="anchors"></a>**Keep it anchored after rewording**: when you change the commented text, add an `Anchors` row for the thread with `Context` set to the build that has the new wording (e.g. `pr-8`), and `Quote`/`Prefix`/`Suffix` taken from the new text. The widget tries the anchors for its own context first, then the newest, so the comment stays on the right paragraph both in the PR preview (new text) and in production (old text, original anchor) until the PR is merged. Without it, the thread shows up under "Text changed".

## Running the server

```sh
docker run -p 8080:8080 \
  -e GRIST_DOC_URL=https://grist.example.com/api/docs/<docId> \
  -e GRIST_API_KEY=<key> \
  -e FIREBASE_PROJECT_ID=dtinth-auth \
  -e SESSION_SECRET=<32+ random characters> \
  -e WIDGET_ORIGINS=https://dtinth.github.io \
  ghcr.io/dtinth/docs-review-server
```

| Variable                         |                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------ |
| `GRIST_DOC_URL`, `GRIST_API_KEY` | The Grist document. The browser never talks to Grist; only the server holds the key. |
| `FIREBASE_PROJECT_ID`            | Firebase project whose ID tokens are accepted.                                       |
| `SESSION_SECRET`                 | Signs the API's own session tokens (valid 14 days). Changing it signs everyone out.  |
| `WIDGET_ORIGINS`                 | Where `signin.html` is hosted; only that origin may exchange sign-ins for sessions.  |
| `PORT`                           | Default `8080`.                                                                      |

## How sign-in works

1. "Sign in with Google" opens `signin.html` in a popup on the widget's own site, so only that one origin needs to be an authorized domain in Firebase, and its storage is first-party.
2. The popup and the docs page shake hands with `postMessage`, which tells the popup (from the browser, not from a URL parameter) which site asked.
3. The popup signs in with Firebase and sends the ID token, the project and that site's origin to the API. The API verifies the token, checks that the origin belongs to the project and that the person is a member, and returns its own session token.
4. The popup posts the session token back to that origin only. The docs page keeps it in `localStorage`; Firebase's refresh token never leaves the popup.

`signin.html` only sends tokens to API servers listed at build time (`VITE_ALLOWED_APIS`, default `https://docs-review.dt.in.th`), so another site can't use the popup to collect them.

## Development

Tools are pinned in `mise.toml` (Bun, Node, and Java for the Firebase Auth emulator).

```sh
docker run -d -p 8484:8484 -e GRIST_IN_SERVICE=true gristlabs/grist   # local Grist for tests

bun install && bun run lint              # lint + format check (bun run fix to apply)
cd server && bun install && bun test     # API tests against local Grist
cd widget && bun install && bun test src # anchoring tests
cd e2e && bun install && PATH="$PWD/node_modules/.bin:$PATH" bunx playwright test
```

The end-to-end test runs the Firebase Auth emulator, the API, the widget and a sample docs site on separate origins, signs in through the real popup and token exchange (emulator builds of `signin.html` take the account by `prompt()` instead of Google's UI), and comments, suggests, replies and resolves.
