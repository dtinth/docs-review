// Starts everything the end-to-end test needs except Grist and the Firebase
// Auth emulator, each on its own origin like in production:
//   :4100  a docs site that embeds the widget
//   :4101  the widget's static site (review.js + signin.html)
//   :4102  the API

import { join } from 'node:path'
import { createApp } from '../server/src/app'
import { firebaseVerifier, Sessions } from '../server/src/auth'
import { setupGrist } from '../server/src/setup-grist'
import { GristStore } from '../server/src/store'

const GRIST = process.env.GRIST_TEST_URL ?? 'http://localhost:8484'
const SITE = 'http://localhost:4100'
const WIDGET = 'http://localhost:4101'
const API = 'http://localhost:4102'
export const FIREBASE_PROJECT = 'demo-docs-review'
const widgetDir = join(import.meta.dir, '../widget')
const distDir = join(widgetDir, 'dist-e2e')

const env = {
  ...process.env,
  VITE_FIREBASE_PROJECT_ID: FIREBASE_PROJECT,
  VITE_FIREBASE_API_KEY: 'fake-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'localhost',
  VITE_FIREBASE_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099',
  VITE_ALLOWED_APIS: API,
}
for (const config of ['vite.config.ts', 'vite.review.config.ts']) {
  const build = Bun.spawnSync(
    [
      'bunx',
      'vite',
      'build',
      '-c',
      config,
      '--outDir',
      distDir,
      ...(config === 'vite.config.ts' ? ['--emptyOutDir'] : []),
    ],
    {
      cwd: widgetDir,
      env,
      stdout: 'inherit',
      stderr: 'inherit',
    },
  )
  if (build.exitCode !== 0) process.exit(1)
}

const docId = await (
  await fetch(`${GRIST}/api/docs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documentName: 'docs-review-e2e' }),
  })
).json()
const docUrl = `${GRIST}/api/docs/${docId}`
await setupGrist(docUrl)
for (const [table, records] of Object.entries({
  Projects: [{ Project: 'demo', Origins: SITE }],
  Members: [{ Project: 'demo', Email: 'reviewer@example.com' }],
})) {
  await fetch(`${docUrl}/tables/${table}/records`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records: records.map(fields => ({ fields })) }),
  })
}
console.log(`Grist doc: ${docUrl}`)
await Bun.write(join(import.meta.dir, '.grist-doc-url'), docUrl)

const app = createApp({
  store: new GristStore({ docUrl }),
  sessions: new Sessions('e2e-secret-e2e-secret-e2e-secret!'),
  verifyIdToken: firebaseVerifier(FIREBASE_PROJECT, { emulator: true }),
  widgetOrigins: [WIDGET],
})
Bun.serve({ port: 4102, fetch: app.fetch })

function staticServer(port: number, dir: string) {
  Bun.serve({
    port,
    async fetch(req) {
      let path = new URL(req.url).pathname
      if (path.endsWith('/')) path += 'index.html'
      const file = Bun.file(join(dir, path))
      return (await file.exists()) ? new Response(file) : new Response('Not found', { status: 404 })
    },
  })
}
staticServer(4100, join(import.meta.dir, 'site'))
staticServer(4101, distDir)
console.log('e2e servers ready')
