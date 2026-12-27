import test from 'node:test'
import assert from 'node:assert/strict'
import {importInventory} from '../src/lib/inventoryImport.ts'
import {normalizeHttpOrigin} from '../src/lib/httpOrigin.ts'
import {executeAllowedTool,parseJsonObject} from '../src/lib/toolPolicy.ts'
import * as XLSX from 'xlsx'
import {readFileSync} from 'node:fs'
import {applyProviderPatch,loadScopedProviderConfig,providerCredentialScope,providerFetch} from '../src/lib/providerSecurity.ts'
import type { LlmConfig } from '../src/types/ha.ts'

test('partial slim inventory round trip without mutation',()=>{
 const raw={ha_url:'https://synthetic.invalid', sensors:[{entity_id:'sensor.synthetic',state:'5',name:'Synthetic'}]};const inv=importInventory(raw);assert.equal(inv.sensors[0].state,'5');assert.deepEqual(inv.sensors[0].attributes,{});assert.deepEqual(inv.automations,[]);assert.equal(inv.ha_url,raw.ha_url);assert.equal('attributes' in raw.sensors[0],false)
})
test('reject malformed/duplicates',()=>{ for(const data of [null,{}, {sensors:{}}, {sensors:[{entity_id:'bad',state:'ok'}]}, {sensors:[{entity_id:'sensor.test',state:'x'}],actuators:[{entity_id:'sensor.test',state:'x'}]}]) assert.throws(()=>importInventory(data)) })
test('strict HTTP origin',()=>{assert.equal(normalizeHttpOrigin(' https://synthetic.invalid/ '),'https://synthetic.invalid');for(const url of ['file:///path','https://user:pass@synthetic.invalid','https://synthetic.invalid/path','https://synthetic.invalid/?x=1'])assert.throws(()=>normalizeHttpOrigin(url))})
test('tool allowlist and mutation consent fail closed',async()=>{let calls=0;const exec=async()=>{calls++;return 'ok'};assert.deepEqual(await executeAllowedTool('write','{}',['read'],['write'],()=>true,exec),{error:'Herramienta no habilitada'});assert.deepEqual(await executeAllowedTool('write','{}',['write'],['write'],undefined,exec),{error:'Acción no autorizada'});await executeAllowedTool('write','{}',['write'],['write'],()=>false,exec);await executeAllowedTool('read','[]',['read'],['write'],undefined,exec);assert.equal(calls,0);assert.equal(await executeAllowedTool('read','{}',['read'],['write'],undefined,exec),'ok');assert.equal(await executeAllowedTool('write','{}',['write'],['write'],()=>true,exec),'ok');assert.equal(calls,2)})
test('manual JSON refuses malformed data',()=>{assert.deepEqual(parseJsonObject(''),{});assert.deepEqual(parseJsonObject('{"x":1}'),{x:1});for(const raw of ['{','null','[]','"text"'])assert.throws(()=>parseJsonObject(raw))})
test('SheetJS writes synthetic worksheet and keeps formula-like values as text',()=>{const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Name','Value'],['synthetic','=1+1']]),'Test');const bytes=XLSX.write(wb,{type:'buffer',bookType:'xlsx'});const parsed=XLSX.read(bytes,{type:'buffer'});assert.equal(parsed.Sheets.Test.B2.v,'=1+1');assert.equal(parsed.Sheets.Test.B2.f,undefined);assert.equal(XLSX.version,'0.20.3')})
test('package semver and display version agree',()=>{const changelog=readFileSync('CHANGELOG.md','utf8');const version=changelog.match(/^## (\d+\.\d+\.\d+)/m)?.[1];const pkg=JSON.parse(readFileSync('package.json','utf8'));assert.equal(version,'26.12.027');assert.equal(pkg.releaseVersion,version);const [year,month,ndd]=version!.split('.');const semver=`${Number(year)}.${Number(month)}.${Number(ndd.slice(1))*10+Number(ndd[0])}`;assert.equal(semver,pkg.version);const lock=JSON.parse(readFileSync('package-lock.json','utf8'));assert.equal(lock.version,semver);assert.equal(lock.packages[''].version,semver)})

test('provider credentials are scoped and legacy configuration clears unverifiable keys',()=>{
 const cfg={provider:'openai',apiKey:'synthetic-only',ollamaUrl:'http://localhost:11434',ollamaModel:'test',openaiModel:'test',claudeModel:'test'} satisfies LlmConfig;
 assert.equal(applyProviderPatch(cfg,{provider:'openrouter'}).apiKey,''); assert.equal(applyProviderPatch(cfg,{openaiModel:'other'}).apiKey,cfg.apiKey);
 const gateway={...cfg,provider:'omniroute' as const,omnirouteUrl:'https://synthetic.invalid/v1'};
 assert.equal(applyProviderPatch(gateway,{omnirouteUrl:'https://different.invalid/v1'}).apiKey,'');
 assert.equal(loadScopedProviderConfig(cfg).apiKey,'');assert.equal(loadScopedProviderConfig({...cfg,credentialScope:providerCredentialScope(cfg)}).apiKey,cfg.apiKey);
 assert.equal(loadScopedProviderConfig({...gateway,credentialScope:providerCredentialScope(cfg)}).apiKey,'');
});
test('provider transport refuses unsafe URL and never allows redirects or cookies',async()=>{
 const previous=globalThis.fetch;let seen:RequestInit|undefined;
 globalThis.fetch=async (_url,init)=>{seen=init;return new Response('{}')};
 try {for(const bad of ['file:///tmp/x','https://user:pass@synthetic.invalid/v1','https://synthetic.invalid/v1?key=x','//synthetic.invalid/v1'])assert.throws(()=>providerFetch(bad));
 await providerFetch('https://synthetic.invalid/v1',{credentials:'include',redirect:'follow'});assert.equal(seen?.credentials,'omit');assert.equal(seen?.redirect,'error');assert.equal(seen?.referrerPolicy,'no-referrer');
 } finally {globalThis.fetch=previous}
});
