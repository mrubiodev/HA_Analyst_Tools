import type { LlmConfig } from '../types/ha'

// A secret belongs to one deliberately selected provider and destination.
export function providerCredentialScope(config: LlmConfig): string {
  return config.provider === 'omniroute' ? `omniroute:${(config.omnirouteUrl || 'http://localhost:20128/v1').trim()}` : config.provider
}

export function applyProviderPatch(config: LlmConfig, patch: Partial<LlmConfig>): LlmConfig {
  const next = { ...config, ...patch }
  if (providerCredentialScope(config) !== providerCredentialScope(next)) next.apiKey = ''
  return next
}

export function loadScopedProviderConfig(config: LlmConfig & { credentialScope?: string }): LlmConfig {
  const { credentialScope, ...rest } = config
  return { ...rest, apiKey: credentialScope === providerCredentialScope(rest) && typeof rest.apiKey === 'string' ? rest.apiKey : '' }
}

// Public frontend must not follow redirects carrying chat/inventory or custom API headers.
export function providerFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const localProxy = /^\/llmstudio-proxy\/(?:api\/v1\/models|v1\/(?:models|chat\/completions))$/.test(url)
  if (!localProxy) {
    const parsed = new URL(url)
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error('Direcci\u00f3n de proveedor no v\u00e1lida')
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
    if (typeof location !== 'undefined' && location.protocol === 'https:' && parsed.protocol !== 'https:' && !loopback) throw new Error('El proveedor debe usar HTTPS en una p\u00e1gina HTTPS')
  }
  return fetch(url, { ...init, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
}
