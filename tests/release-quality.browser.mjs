import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const port=process.env.HA_TEST_PORT || '4217'
const base=`http://127.0.0.1:${port}`
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'ignore',windowsHide:true})
let browser
try {
 for(let i=0;i<80;i++){try{if((await fetch(base)).ok)break}catch{};await new Promise(r=>setTimeout(r,200))}
 assert.equal((await fetch(`${base}/ha-proxy/api/`,{headers:{'X-HA-Base':'file:///does-not-exist'}})).status,400)
 assert.equal((await fetch(`${base}/ha-proxy/api/`,{headers:{'X-HA-Base':'https://synthetic.invalid',Origin:'https://synthetic.invalid'}})).status,403)
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,headless:true})
 for (const width of [1280,390]) {
  const page=await browser.newPage({viewport:{width,height:900},acceptDownloads:true})
  const errors=[];page.on('pageerror',e=>errors.push(String(e)))
  let requests=0;let posts=0;let posted
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());if(url.origin!==base)return route.abort()
   if(url.pathname.startsWith('/ha-proxy/')) {
    requests++; if(route.request().method()==='POST'){posts++;posted=route.request().postDataJSON()}
    const data=url.pathname.endsWith('/states')?[{entity_id:'sensor.synthetic',state:'5',attributes:{friendly_name:'Synthetic online'},last_changed:'2026-12-27T00:00:00Z',last_updated:'2026-12-27T00:00:00Z'}]:{message:'API running.'}
    return route.fulfill({json:data})
   }
   return route.continue()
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
  await page.close();console.log(`PASS Edge ${width}px: historial, conexión sintética, JSON inválido, importación parcial offline, credencial eliminada, API/agente sin conexión`)
 }
} finally {if(browser)await browser.close();server.kill()}
