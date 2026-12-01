import { createApp } from './app'
import { firebaseVerifier, Sessions } from './auth'
import { GristStore } from './store'

function env(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing environment variable ${name}`)
  return value
}

const emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST
if (emulator)
  console.warn(`Accepting unsigned tokens from the Firebase Auth emulator (${emulator}). Never do this in production.`)

const app = createApp({
  store: new GristStore({ docUrl: env('GRIST_DOC_URL'), apiKey: process.env.GRIST_API_KEY }),
  sessions: new Sessions(env('SESSION_SECRET')),
  verifyIdToken: firebaseVerifier(env('FIREBASE_PROJECT_ID'), { emulator: Boolean(emulator) }),
  widgetOrigins: env('WIDGET_ORIGINS')
    .split(/[\s,]+/)
    .filter(Boolean),
})

const port = Number(process.env.PORT ?? 8080)
Bun.serve({ port, fetch: app.fetch })
console.log(`docs-review API listening on :${port}`)
