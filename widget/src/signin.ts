// The sign-in popup. Runs on the widget's own site, so only this one origin
// needs to be authorized in Firebase, and its storage is first-party.

import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth'
import { allowedApis, authEmulatorUrl, firebaseConfig } from './firebase-config'

const app = document.getElementById('app')!
const params = new URL(location.href).searchParams
const api = (params.get('api') ?? '').replace(/\/+$/, '')
const project = params.get('project') ?? ''

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

function show(...children: Node[]) {
  app.replaceChildren(el('h1', { textContent: 'Sign in to review' }), ...children)
}

function fail(message: string) {
  show(el('p', { className: 'error', textContent: message }))
}

/** Waits for the page that opened us to say hello, which tells us its origin. */
function handshake(): Promise<string> {
  return new Promise((resolve) => {
    window.addEventListener('message', (event) => {
      if (event.source === window.opener && (event.data as { type?: string })?.type === 'docs-review:hello') {
        resolve(event.origin)
      }
    })
    window.opener.postMessage({ type: 'docs-review:ready' }, '*')
  })
}

async function main() {
  if (!window.opener) return fail('Open this page from a documentation site’s Review panel.')
  if (!allowedApis.includes(api)) return fail(`This sign-in page does not work with ${api || 'that server'}.`)
  if (!project) return fail('No project given.')
  const origin = await handshake()

  const auth = getAuth(initializeApp(firebaseConfig))
  if (authEmulatorUrl) connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true })

  const intro = () =>
    el('p', {}, 'Review ', el('strong', { textContent: project }), ' on ', el('strong', { textContent: new URL(origin).host }))

  async function exchange(user: User, button: HTMLButtonElement) {
    button.disabled = true
    try {
      const res = await fetch(`${api}/api/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: await user.getIdToken(), project, origin }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
      if (res.ok) {
        window.opener.postMessage({ type: 'docs-review:session', session: data }, origin)
        window.close()
        return
      }
      if (data.error === 'not-member') {
        show(
          intro(),
          el('p', { className: 'error' }, el('strong', { textContent: user.email ?? '' }), ' is not on the reviewer list. Ask the project owner to add you.'),
          el('button', { textContent: 'Use another account', onclick: () => signOut(auth) }),
        )
      } else {
        show(intro(), el('p', { className: 'error', textContent: data.message ?? `Sign-in failed (${res.status})` }))
      }
    } catch (error) {
      button.disabled = false
      show(intro(), el('p', { className: 'error', textContent: `Could not reach the review server: ${error}` }))
    }
  }

  // Set while the Google popup is open, so the new user continues straight away.
  let justSignedIn = false

  onAuthStateChanged(auth, (user) => {
    if (user) {
      const go: HTMLButtonElement = el('button', { className: 'primary', textContent: `Continue as ${user.email}`, onclick: () => exchange(user, go) })
      show(intro(), go, el('button', { textContent: 'Use another account', onclick: () => signOut(auth) }))
      if (justSignedIn) {
        justSignedIn = false
        exchange(user, go)
      }
    } else {
      const go: HTMLButtonElement = el('button', {
        className: 'primary',
        textContent: 'Sign in with Google',
        onclick: async () => {
          go.disabled = true
          justSignedIn = true
          try {
            await signInWithPopup(auth, new GoogleAuthProvider())
          } catch (error) {
            justSignedIn = false
            go.disabled = false
            if ((error as { code?: string }).code !== 'auth/popup-closed-by-user') {
              show(intro(), go, el('p', { className: 'error', textContent: String(error) }))
            }
          }
        },
      })
      show(intro(), go)
    }
  })
}

main()
