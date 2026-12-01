// Matching a request's origin against a project's Origins lines.
//
// A line is either an exact origin (`https://docs.example.com`) or an origin
// with one `*` in the host (`https://mysite--pr-*.web.app`). The `*` stands for
// one or more characters within a single DNS label, never a dot, so it can't
// reach into another domain. Scheme and port must match exactly.

const ORIGIN = /^([a-z][a-z0-9+.-]*):\/\/([^/:?#]+)(:\d+)?$/

export function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '').toLowerCase()
}

function hostPattern(host: string): RegExp | null {
  const parts = host.split('*')
  if (parts.length !== 2) return null
  const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^${literal(parts[0] ?? '')}[a-z0-9-]+${literal(parts[1] ?? '')}$`)
}

export function originMatches(pattern: string, origin: string): boolean {
  const p = normalizeOrigin(pattern)
  const o = normalizeOrigin(origin)
  if (!p.includes('*')) return p === o
  const [, pScheme, pHost = '', pPort = ''] = p.match(ORIGIN) ?? []
  const [, oScheme, oHost = '', oPort = ''] = o.match(ORIGIN) ?? []
  if (!pScheme || !oScheme || pScheme !== oScheme || pPort !== oPort) return false
  return hostPattern(pHost)?.test(oHost) ?? false
}

export function isAllowedOrigin(patterns: readonly string[], origin: string): boolean {
  return patterns.some(pattern => originMatches(pattern, origin))
}
