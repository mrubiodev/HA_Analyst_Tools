export function parseJsonObject(raw:string):Record<string,unknown> {
  const data:unknown = raw.trim() ? JSON.parse(raw) : {}
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Debe ser un objeto JSON válido')
  return data as Record<string,unknown>
}
export async function executeAllowedTool<T>(name:string, raw:string, allowed:readonly string[], actions:readonly string[], authorize:((name:string,args:Record<string,unknown>)=>boolean|Promise<boolean>)|undefined, execute:(name:string,args:Record<string,unknown>)=>Promise<T>):Promise<T|{error:string}> {
  if (!allowed.includes(name)) return {error:'Herramienta no habilitada'}
  try {
    const args:unknown=JSON.parse(raw)
    if (!args || typeof args !== 'object' || Array.isArray(args)) return {error:'Argumentos inválidos'}
    if (actions.includes(name) && (!authorize || !await authorize(name,args as Record<string,unknown>))) return {error:'Acción no autorizada'}
    return await execute(name,args as Record<string,unknown>)
  } catch { return {error:'No se pudo ejecutar la herramienta'} }
}
