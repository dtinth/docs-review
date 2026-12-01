// Entry point of review.js: mounts the panel in a <docs-review> element's shadow root.

import { render } from 'preact'
import { readConfig } from './config'
import { installPageStyles } from './highlights'
import { App } from './panel'
import { CSS_TEXT } from './styles'
import { html } from './ui'

function start(script: HTMLScriptElement) {
  const config = readConfig(script)
  installPageStyles()
  const host = document.createElement('docs-review')
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = CSS_TEXT
  const mount = document.createElement('div')
  shadow.append(style, mount)
  document.body.append(host)
  render(html`<${App} config=${config} host=${host} shadow=${shadow} />`, mount)
}

const script = document.currentScript as HTMLScriptElement | null
if (!script) {
  console.error('docs-review: load review.js with a classic <script> tag')
} else if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => start(script))
} else {
  start(script)
}
