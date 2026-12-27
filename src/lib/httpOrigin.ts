export function normalizeHttpOrigin(value: string): string {
  const url = new URL(value.trim())
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('Se requiere un origen HTTP(S) sin credenciales, ruta, parámetros ni fragmento')
  return url.origin
}
