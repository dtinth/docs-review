// Creates any missing docs-review tables in a Grist document.
//   GRIST_DOC_URL=https://grist.example.com/api/docs/<docId> GRIST_API_KEY=... bun src/setup-grist.ts

import { gristTableDefinitions } from './schema'

export async function setupGrist(docUrl: string, apiKey?: string): Promise<string[]> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  const existing = await fetch(`${docUrl}/tables`, { headers })
  if (!existing.ok) throw new Error(`GET tables: ${existing.status} ${await existing.text()}`)
  const have = new Set(((await existing.json()) as { tables: { id: string }[] }).tables.map((t) => t.id))
  const missing = gristTableDefinitions().filter((t) => !have.has(t.id))
  if (missing.length > 0) {
    const res = await fetch(`${docUrl}/tables`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ tables: missing }),
    })
    if (!res.ok) throw new Error(`POST tables: ${res.status} ${await res.text()}`)
  }
  return missing.map((t) => t.id)
}

if (import.meta.main) {
  const docUrl = process.env.GRIST_DOC_URL
  if (!docUrl) throw new Error('Set GRIST_DOC_URL to https://<grist>/api/docs/<docId>')
  const created = await setupGrist(docUrl, process.env.GRIST_API_KEY)
  console.log(created.length ? `Created tables: ${created.join(', ')}` : 'All tables already exist')
}
