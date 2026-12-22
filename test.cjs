const {chromium}=require("playwright"),fs=require("fs"),assert=require("assert"),crypto=require("crypto")
const base="https://mallikaakash.github.io/opportunity-dashboard/"
const key=crypto.randomBytes(32)
const phrase=crypto.randomBytes(12).toString('hex')
const envelope=require('./wrap.cjs')(key,phrase)
function encrypted(name,rows){
  const iv=crypto.randomBytes(12),c=crypto.createCipheriv("aes-256-gcm",key,iv)
  c.setAAD(Buffer.from(name))
  return Buffer.concat([iv,c.update(JSON.stringify(rows)),c.final(),c.getAuthTag()])
}
;(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true})
 try{
 for (const width of [390,1280]){
  const p=await browser.newPage({viewport:{width,height:850}})
  p.setDefaultTimeout(5000)
  await p.route("**/*",route=>{
   let file=route.request().url().slice(base.length).split("?")[0]||"index.html"
   if(file==="unlock.bin")return route.fulfill({body:envelope})
   if(!['index.html','app.js','style.css','general.bin','research.bin'].includes(file))return route.abort()
   if(file.endsWith(".bin")){
     const feed=file.split('.')[0]
     return route.fulfill({body:encrypted(feed,(feed==='general'?['Shared']:['Aakash','Violina']).map(owner=>({owner,kind:owner==='Aakash'?'Workshop':'Lab or team',title:feed,url:'https://example.org/'+feed,status:feed==='general'?'Shortlist':'open',date:feed==='general'?'2026-12-20':'2026-12-21',contact:'pi@lab.example',role:'Research assistant',project:'Comparison study',rulesUrl:'https://example.org/criteria',category:'Sample',score:'81'})))})
   }
   return route.fulfill({path:'docs/'+file})
  })
  await p.goto(base)
  await p.fill('#key','wrong phrase');await p.click('.primary')
  await p.waitForSelector('#error:has-text("Could not unlock")')
  await p.fill('#key',phrase);await p.click('.primary')
  await p.waitForSelector('.row')
  assert.equal(await p.locator('.row').count(),3)
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await p.selectOption('#agent','Research')
  assert.equal(await p.locator('.row').count(),2)
  await p.click('[data-view=calls]')
  assert.equal(await p.textContent('.tag'),'Aakash')
  await p.click('[data-view=labs]')
  assert.equal(await p.textContent('.tag'),'Violina')
  assert.equal(await p.locator('.row .contact').getAttribute('href'),'mailto:pi@lab.example')
  assert(await p.locator('.row').getByText('Comparison study').isVisible())
  await p.click('.title')
  assert.equal(await p.locator('dialog .contact').getAttribute('href'),'mailto:pi@lab.example')
  assert(await p.locator('dialog a[href="https://example.org/criteria"]').isVisible())
  await p.click('dialog button')
  await p.click('[data-view=all]')
  await p.selectOption('#agent','Violina')
  assert.equal(await p.textContent('.tag'),'Violina')
  assert.equal(await p.locator('.row').count(),1)
  await p.selectOption('#agent','')
  await p.fill('#q','nomatch')
  assert.equal(await p.locator('.row').count(),0)
  await p.fill('#q','')
  await p.selectOption('#date','2026-12-21')
  assert.equal(await p.textContent('.title'),'research')
  await p.selectOption('#agent','Aakash')
  assert.equal(await p.textContent('.tag'),'Aakash')
  await p.click('.save')
  await p.selectOption('#agent','Research')
  await p.click('[data-view=saved]')
  assert.equal(await p.locator('.row').count(),1)
  await p.click('.title'); await p.click('dialog button')
  const [download]=await Promise.all([p.waitForEvent('download'),p.click('#export')])
  assert(fs.readFileSync(await download.path(),'utf8').includes('Interested'))
  await p.click('#lock');await p.waitForSelector('#gate')
  console.log(width,'passed')
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
