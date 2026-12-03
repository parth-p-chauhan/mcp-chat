import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export type McpUiCsp = {
  connectDomains?: string[]
  resourceDomains?: string[]
  frameDomains?: string[]
  baseUriDomains?: string[]
}

const here = dirname(fileURLToPath(import.meta.url))

export const sandboxHtml = readFileSync(join(here, 'sandbox/page.html'), 'utf8')
export const sandboxScript = readFileSync(join(here, 'sandbox/proxy.js'), 'utf8')

/** Origins allowed to embed the sandbox. Each is a different origin from it. */
const HOST_ORIGINS = (
  process.env.WEB_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

/**
 * Reject anything that could break out of a CSP directive. Domains are
 * server-declared, but they still arrive over the wire and must not be able to
 * inject `;` or CSP keywords such as 'unsafe-eval'.
 */
function sanitizeDomains(domains: unknown): string[] {
  if (!Array.isArray(domains)) return []
  return domains.filter(
    (domain): domain is string =>
      typeof domain === 'string' &&
      /^[a-z][a-z0-9+.-]*:\/\/[^\s;'"]+$/i.test(domain),
  )
}

function sources(domains: unknown): string {
  return sanitizeDomains(domains).join(' ')
}

/**
 * Build the CSP applied to the sandbox document. The inner view inherits it
 * (document.write keeps the response policy), so this is the effective policy
 * for untrusted app HTML as well.
 *
 * Inline scripts/styles are required because MCP App views are typically
 * single-file bundles. That is acceptable because the document lives on an
 * isolated origin with no access to the host.
 */
export function buildSandboxCsp(csp: McpUiCsp = {}): string {
  const resource = sources(csp.resourceDomains)
  const connect = sources(csp.connectDomains) || "'none'"
  const frames = sources(csp.frameDomains) || "'none'"
  const base = sources(csp.baseUriDomains) || "'none'"
  const withResource = resource ? ` ${resource}` : ''

  const directives = [
    "default-src 'none'",
    `script-src 'self' 'unsafe-inline'${withResource}`,
    `style-src 'self' 'unsafe-inline'${withResource}`,
    `img-src 'self' data: blob:${withResource}`,
    `font-src 'self' data:${withResource}`,
    `media-src 'self' data: blob:${withResource}`,
    `connect-src ${connect}`,
    `worker-src 'self' blob:${withResource}`,
    `frame-src ${frames}`,
    `base-uri ${base}`,
    "object-src 'none'",
    "form-action 'none'",
    `frame-ancestors ${HOST_ORIGINS.join(' ')}`,
  ]

  return directives.join('; ')
}

export function parseCsp(raw: string | undefined): McpUiCsp {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as McpUiCsp
    }
  } catch {
    // Malformed CSP metadata falls back to the restrictive default.
  }
  return {}
}
