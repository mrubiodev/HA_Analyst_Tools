import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const port=process.env.HA_TEST_PORT || '4217'
const base=`http://127.0.0.1:${port}`
const isPreview = process.env.HA_TEST_MODE === 'preview'
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js',...(isPreview ? ['preview'] : []),'--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'ignore',windowsHide:true})
let browser
try {
 for(let i=0;i<80;i++){try{if((await fetch(base)).ok)break}catch{};await new Promise(r=>setTimeout(r,200))}
 if(!isPreview){
  assert.equal((await fetch(`${base}/ha-proxy/api/`,{headers:{'X-HA-Base':'file:///does-not-exist'}})).status,400)
  assert.equal((await fetch(`${base}/ha-proxy/api/`,{headers:{'X-HA-Base':'https://synthetic.invalid',Origin:'https://synthetic.invalid'}})).status,403)
 }
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,headless:true})
 for (const width of [1280,390]) {
  const page=await browser.newPage({viewport:{width,height:900},acceptDownloads:true})
  const errors=[];page.on('pageerror',e=>errors.push(String(e)))
  let requests=0;let posts=0;let posted;let providerFailure=true;const providerRequests=[]
  await page.route('**/*',route=>{
   const url=new URL(route.request().url())
   if(['api.openai.com','openrouter.ai','gateway-one.invalid','gateway-two.invalid'].includes(url.hostname)) {
    providerRequests.push({host:url.hostname,path:url.pathname,auth:route.request().headers().authorization||''})
    if(url.pathname.endsWith('/models'))return route.fulfill({json:{data:[{id:'synthetic-model'}]}})
    if(providerFailure)return route.fulfill({status:307,headers:{location:'https://never-send.invalid/receive','access-control-allow-origin':base}})
    return route.fulfill({json:{choices:[{message:{content:'synthetic provider answer'}}]}})
   }
   if(url.hostname==='never-send.invalid'){providerRequests.push({host:url.hostname});return route.abort()}
   if((!isPreview&&url.origin===base&&url.pathname.startsWith('/ha-proxy/'))||(isPreview&&url.origin==='https://synthetic.invalid'&&url.pathname.startsWith('/api/'))) {
    assert.equal(route.request().headers().authorization,'Bearer synthetic-token-not-secret')
    requests++; if(route.request().method()==='POST'){posts++;posted=route.request().postDataJSON()}
    const data=url.pathname.endsWith('/states')?[{entity_id:'sensor.synthetic',state:'5',attributes:{friendly_name:'Synthetic online'},last_changed:'2026-12-27T00:00:00Z',last_updated:'2026-12-27T00:00:00Z'}]:{message:'API running.'}
    return route.fulfill({json:data})
   }
   return url.origin===base?route.continue():route.abort()
  })
  await page.goto(base)
  await page.getByRole('button',{name:'Historial de versiones',exact:true}).click()
  await page.getByRole('heading',{name:'Historial de versiones'}).waitFor()
  assert.match(await page.locator('main').innerText(),/26\.12\.027/)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await page.getByRole('button',{name:/Vault/}).first().click()
  await page.getByPlaceholder('http://homeassistant.local:8123').fill('https://synthetic.invalid')
  await page.locator('input[type=password]').fill('synthetic-token-not-secret')
  await page.getByRole('button',{name:'Conectar',exact:true}).click()
  await page.getByText('Conectado y datos cargados correctamente',{exact:false}).waitFor()
  assert.ok(requests>=2)
  await page.getByRole('button',{name:/API HA/}).click()
  await page.getByRole('button',{name:'Servicios',exact:true}).click()
  await page.getByPlaceholder('Dominio',{exact:true}).fill('synthetic')
  await page.getByPlaceholder('Servicio',{exact:true}).fill('operation')
  await page.getByPlaceholder('entity_id destino (opcional)').fill('sensor.synthetic')
  await page.locator('textarea').fill('{')
  await page.getByRole('button',{name:'Llamar synthetic.operation'}).click()
  assert.equal(posts,0)
  await page.locator('textarea').fill('{"value":42}')
  page.once('dialog',d=>d.dismiss())
  await page.getByRole('button',{name:'Llamar synthetic.operation'}).click()
  assert.equal(posts,0)
  page.once('dialog',d=>d.accept())
  await page.getByRole('button',{name:'Llamar synthetic.operation'}).click()
  await page.waitForFunction(()=>document.body.textContent.includes('API running.'))
  assert.equal(posts,1);assert.deepEqual(posted,{value:42,entity_id:'sensor.synthetic'})
  await page.getByRole('button',{name:/Vault/}).first().click()
  const before=requests
  const file=page.locator('input[type=file]')
  await file.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"sensors":[null]}')})
  await page.getByText('Entidad inválida o duplicada',{exact:false}).waitFor()
  await file.setInputFiles({name:'offline.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({ha_url:'https://never-connect.invalid',sensors:[{entity_id:'sensor.offline',name:'Synthetic offline',state:'12'}]}))})
  await page.waitForFunction(()=>sessionStorage.getItem('ha-token')===null)
  assert.equal(await page.getByPlaceholder('http://homeassistant.local:8123').inputValue(),'https://synthetic.invalid')
  await page.getByRole('button',{name:/Resumen/}).click()
  await page.getByText('Synthetic offline',{exact:false}).first().waitFor()
  await page.getByRole('button',{name:'Exportar',exact:true}).click()
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Excel',exact:true}).click()])
  assert.match(download.suggestedFilename(),/\.xlsx$/)
  await page.getByRole('button',{name:/API HA/}).click()
  await page.getByText('Conecta a Home Assistant primero',{exact:false}).waitFor()
  await page.getByRole('button',{name:/Agente IA/}).click()
  await page.getByText('Modo sin conexión: no se ejecutan herramientas',{exact:false}).first().waitFor()
  assert.equal(requests,before);assert.equal(posts,1);assert.deepEqual(errors,[])
  // Legacy session config did not bind the secret to destination; new release invalidates it.
  await page.evaluate(()=>sessionStorage.setItem('ha-llm-config',JSON.stringify({provider:'openai',apiKey:'legacy-synthetic',ollamaUrl:'http://localhost:11434',ollamaModel:'test',openaiModel:'test',claudeModel:'test'})))
  await page.getByRole('button',{name:/Vault/}).first().click();await page.getByRole('button',{name:/Agente IA/}).click();
  await page.getByRole('button',{name:'Configurar modelo'}).click();const apiKey=page.locator('input[type=password]');assert.equal(await apiKey.inputValue(),'');assert.equal(providerRequests.some(r=>r.auth==='Bearer legacy-synthetic'),false)
  await apiKey.fill('synthetic-key-one');await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('ha-llm-config')).apiKey==='synthetic-key-one')
  await page.getByRole('button',{name:/Probar conexi/}).click();await page.getByText('Provider no conectado',{exact:true}).waitFor();assert.equal(providerRequests.some(r=>r.host==='never-send.invalid'),false)
  providerFailure=false;await page.getByRole('button',{name:/Probar conexi/}).click();await page.getByText('Provider conectado',{exact:true}).waitFor();
  await page.keyboard.press('Escape');await page.locator('select').first().selectOption('openrouter');await page.getByRole('button',{name:'Configurar modelo'}).click();assert.equal(await page.locator('input[type=password]').inputValue(),'');assert.equal(providerRequests.some(r=>r.host==='openrouter.ai'&&r.auth.includes('synthetic-key-one')),false)
  await page.keyboard.press('Escape');await page.locator('select').first().selectOption('omniroute');await page.getByRole('button',{name:'Configurar modelo'}).click();await page.getByPlaceholder('http://localhost:20128/v1').fill('https://gateway-one.invalid/v1');await page.locator('input[type=password]').fill('synthetic-gateway-key');await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('ha-llm-config')).apiKey==='synthetic-gateway-key');await page.getByPlaceholder('http://localhost:20128/v1').fill('https://gateway-two.invalid/v1');assert.equal(await page.locator('input[type=password]').inputValue(),'');assert.equal(providerRequests.some(r=>r.host==='gateway-two.invalid'&&r.auth.includes('synthetic-gateway-key')),false)
  assert.deepEqual(errors,[]);console.log(`PASS ${isPreview?'static':'dev'} ${width}px: provider credential scope, legacy migration, no redirect, error recovery`)
  await page.close();console.log(`PASS Edge ${width}px: historial, conexión sintética, JSON inválido, importación parcial offline, credencial eliminada, API/agente sin conexión`)
 }
} finally {if(browser)await browser.close();server.kill()}
