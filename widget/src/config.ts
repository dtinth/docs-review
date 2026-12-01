// Reads the integration settings from the script tag and <meta> tags:
//
//   <meta name="docs-review:page" content="getting-started">   stable page id (default: URL path)
//   <meta name="docs-review:context" content="pr-8">          where this build is (default: "")
//   <meta name="docs-review:commit" content="abc123">         build commit (default: "")
//   <script async src=".../review.js" data-project="grist-kit" data-api="https://docs-review.dt.in.th"></script>
//   (optional data-color-scheme="dark" or "light" on the script tag; default follows the OS)

export type Config = {
  project: string
  api: string
  signinUrl: string
  page: string
  context: string
  commit: string
  root: Element
  colorScheme: 'light' | 'dark' | null
}

function meta(name: string): string | null {
  return document.querySelector<HTMLMetaElement>(`meta[name="docs-review:${name}"]`)?.content ?? null
}

export function readConfig(script: HTMLScriptElement): Config {
  const project = script.dataset.project
  const api = script.dataset.api
  if (!project || !api) throw new Error('docs-review: the script tag needs data-project and data-api')
  return {
    project,
    api: api.replace(/\/+$/, ''),
    signinUrl: new URL('signin.html', script.src).href,
    page: meta('page') || location.pathname,
    context: meta('context') ?? '',
    commit: meta('commit') ?? '',
    colorScheme:
      script.dataset.colorScheme === 'dark' || script.dataset.colorScheme === 'light'
        ? script.dataset.colorScheme
        : null,
    root: document.querySelector('[data-docs-review-root]') ?? document.querySelector('main') ?? document.body,
  }
}
