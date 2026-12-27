import type { Inventory, HaEntity, EntityKind } from '../types/ha'
const sections = ['automations','scenes','groups','scripts','sensors','actuators','others'] as const
const isRecord = (x: unknown): x is Record<string,unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const string = (x: unknown, fallback = '') => typeof x === 'string' ? x : fallback
const nullable = (x:unknown) => typeof x === 'string' ? x : null
export const MAX_INVENTORY_BYTES = 16 * 1024 * 1024
export function importInventory(data:unknown):Inventory {
  if (!isRecord(data) || !sections.some(k => Array.isArray(data[k])) && !Array.isArray(data.areas)) throw new Error('JSON inválido: no contiene secciones de inventario')
  const seen = new Set<string>()
  const output = {generated_at:string(data.generated_at), ha_url:string(data.ha_url), areas:[], automations:[], scenes:[], groups:[], scripts:[], sensors:[], actuators:[], others:[]} as Inventory
  if (data.areas !== undefined) {
    if (!Array.isArray(data.areas)) throw new Error('Áreas inválidas')
    output.areas = data.areas.map(a => {if (!isRecord(a) || typeof a.area_id !== 'string' || typeof a.name !== 'string') throw new Error('Área inválida');return {area_id:a.area_id,name:a.name}})
  }
  for (const section of sections) {
    const values = data[section] ?? []
    if (!Array.isArray(values)) throw new Error(`Sección inválida: ${section}`)
    for (const e of values) {
      if (!isRecord(e) || typeof e.entity_id !== 'string' || !/^[a-z0-9_]+\.[a-z0-9_]+$/i.test(e.entity_id) || typeof e.state !== 'string' || seen.has(e.entity_id)) throw new Error(`Entidad inválida o duplicada: ${section}`)
      seen.add(e.entity_id)
      if (seen.size > 100000) throw new Error('Demasiadas entidades')
      const domain=e.entity_id.split('.')[0]
      const kind:EntityKind = section === 'sensors' ? 'sensor' : section === 'actuators' ? 'actuator' : 'other'
      const base:HaEntity = {entity_id:e.entity_id,name:string(e.name,e.entity_id),domain,state:e.state,unit:string(e.unit),device_class:string(e.device_class),area_id:nullable(e.area_id),area_name:nullable(e.area_name),last_changed:string(e.last_changed),last_updated:string(e.last_updated),attributes:isRecord(e.attributes)?e.attributes:{},kind}
      if(section==='automations') output.automations.push({...base,mode:string(e.mode,'single'),last_triggered:nullable(e.last_triggered)})
      else if(section==='scenes') output.scenes.push({...base,entities_controlled:Array.isArray(e.entities_controlled)?e.entities_controlled.filter((x):x is string=>typeof x==='string'):[]})
      else if(section==='groups') output.groups.push({...base,members:Array.isArray(e.members)?e.members.filter((x):x is string=>typeof x==='string'):[]})
      else if(section==='scripts') output.scripts.push({...base,last_triggered:nullable(e.last_triggered)})
      else output[section].push(base)
    }
  }
  return output
}
