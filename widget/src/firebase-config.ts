// Firebase web config: public values that identify the Firebase project.
// Builds for tests point at the Auth emulator via VITE_FIREBASE_* variables.

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? 'AIzaSyCWu8WmApjNbbhixReOgU_Y31Js6gzdeSg',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? 'dtinth-auth.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? 'dtinth-auth',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '1:642839452534:web:0300e433f9853d4352b857',
}

export const authEmulatorUrl: string | undefined = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_URL

// The sign-in page only hands Firebase tokens to these API servers, so a
// third-party page cannot open it with its own `api` and collect tokens.
export const allowedApis: string[] = (import.meta.env.VITE_ALLOWED_APIS ?? 'https://docs-review.dt.in.th')
  .split(/[\s,]+/)
  .filter(Boolean)
