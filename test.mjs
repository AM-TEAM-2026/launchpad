import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomBytes,createHash,createHmac,pbkdf2Sync} from 'node:crypto'
function mock(){
 const pepper=randomBytes(32).toString('hex'),salt=randomBytes(32).toString('hex')
 const hash=pbkdf2Sync(createHmac('sha256',pepper).update('preview-password').digest(),salt,100000,32,'sha256').toString('hex')
 const recovery=createHash('sha256').update('preview-recovery').digest('hex')
 const store=new Map()
 const BUCKET={
  async get(k){const f=store.get(k);return f?{etag:f.etag,json:async()=>JSON.parse(f.v)}:null},
  async put(k,v,{onlyIf:cond}){
   const f=store.get(k)
   if(cond.etagMatches?cond.etagMatches!==f?.etag:f)return null
   const etag=crypto.randomUUID()
   store.set(k,{v,etag});return {etag}
  }}
 store.set("private/launchpad-account-v1.json",{etag:"a",v:JSON.stringify({salt,hash,recovery,sessions:[],failures:[]})})
 return {BUCKET,store,pepper,ADMIN_SEED:JSON.stringify({pepper,salt,hash,recovery})}
}

import app,{model} from './supabase/functions/launchpad/api.js'
const M=model({}),copy=structuredClone
const link=(id,name=id)=>[name,'https://'+id+'.example/','',id]
const seed=[{id:'store',name:'Store',items:[link('a'),link('b'),link('c')]},{id:'ua',name:'UA',items:[link('d')]}]
const init=()=>M.fresh(seed,1)
test('Stable migration and JSON import validation',()=>{
 const v1=seed.map(g=>({...g,items:g.items.map(a=>a.slice(0,3))}))
 const result=M.migrate(v1)
 assert.deepEqual(result,M.migrate(result))
 const p=M.fresh(result,1)
 assert(M.check(JSON.parse(JSON.stringify(p))))
 p.groups[0].items[0][1]='javascript:alert(1)'
 assert(!M.check(p))
 const q=init();q.groups[0].items.push(link('d'))
 assert(!M.check(q))
})
test('Personal URL wins, new name applies, conflict survives next release, reset clears it',()=>{
 const p=init(),next=copy(seed)
 M.item(p.groups,'a')[1]='https://personal.example/'
 M.item(next,'a')[1]='https://new.example/'
 M.item(next,'a')[0]='Renamed'
 let v=M.merge(p,next,2)
 assert.deepEqual(v.conflicts,['a'])
 assert.deepEqual(M.item(v.groups,'a').slice(0,2),['Renamed','https://personal.example/'])
 v=M.merge(v,next,4)
 assert.deepEqual(v.conflicts,['a'])
 M.resetItem(v,'a')
 assert.deepEqual(v.conflicts,[])
 assert.deepEqual(v.groups,next)
})
test('Manual sort, removal and personal additions survive, restore removed entry',()=>{
 const p=init(),next=copy(seed)
 p.groups[0].items=[link('c'),link('a'),link('mine')]
 next[0].items.push(link('added'));next.reverse()
 const v=M.merge(p,next,2)
 assert.equal(v.groups[0].id,'ua')
 assert.deepEqual(v.groups[1].items.map(a=>a[3]),['c','a','mine','added'])
 assert(!M.item(v.groups,'b'))
 M.resetItem(v,'b');assert(M.item(v.groups,'b'))
})
test('Deleted group retains edited/personal entries, unchanged defaults disappear',()=>{
 const p=init()
 p.groups[0].items.push(link('mine'));p.groups[0].items[0][0]='Me'
 const q=M.merge(p,[seed[1]],2)
 assert.deepEqual(q.groups[0].items.map(a=>a[3]),['a','mine'])
 assert(!M.item(q.base,'a'))
 assert.deepEqual(M.merge(init(),[seed[1]],2).groups,[seed[1]])
})
test('User-deleted category stays deleted. Restoring moves defaults back without duplicates',()=>{
 const p=init()
 M.move(p.groups,0,0,1,0,false)
 p.groups.shift()
 const v=M.merge(p,seed,2)
 assert.equal(v.groups.length,1)
 M.resetGroup(v,'store')
 assert.deepEqual(v.groups,seed)
})
test('Move and Option-copy keep distinct identities and personal placement',()=>{
 const p=init()
 M.move(p.groups,0,1,1,0,true)
 const id=p.groups[1].items[0][3]
 assert.notEqual(id,'b')
 M.move(p.groups,0,0,1,1,false)
 const next=copy(seed);next[0].items.shift()
 const v=M.merge(p,next,2)
 assert.equal(M.owner(v.groups,'a').id,'ua')
 assert.equal(M.owner(v.groups,id).id,'ua')
 assert(M.check(v))
})
test('Untouched user tracks template edits, moves and deletions exactly',()=>{
 const next=copy(seed)
 M.move(next,0,1,1,0,false);next[0].items.reverse()
 next[1].items.push(link('e'));next[0].name='New';next.reverse()
 assert.deepEqual(M.merge(init(),next,2).groups,next)
})
function harness(){
 const env=mock(),origin='https://am-team-2026.github.io'
 const call=(path,details,cookie='',method='POST',source=origin)=>app.fetch(new Request(origin+path,{method,headers:{'X-Launchpad-Session':cookie,Origin:source,'Content-Type':'application/json'},body:details&&JSON.stringify(details)}),env)
 const account=(action,data,cookie)=>call('/api/account/'+action,data,cookie)
 const login=(password='preview-password')=>account('login',{username:'lexiezou',password})
 return {env,call,account,login}
}
const cookie=r=>r.headers.get('X-Launchpad-Session')
test('Same-site admin requests only, fixed 30-day expiry, revoke logout',async()=>{
 const {env,call,login,account}=harness()
 const r=await login(),sid=cookie(r)
 assert.equal(r.status,200)
 assert.match(sid,/^[a-f0-9]{64}$/)
 assert.equal((await call('/api/v2',{},sid)).status,200)
 assert.equal((await call('/api/v2',{},sid,'POST','https://elsewhere')).status,401)
 const row=[...env.store.values()][0],record=JSON.parse(row.v)
 assert(!row.v.includes('preview-password')&&!row.v.includes(sid))
 record.sessions[0].until=Date.now()-1;row.v=JSON.stringify(record)
 assert.equal((await call('/api/v2',{},sid)).status,401)
 const current=cookie(await login())
 assert.equal((await account('logout',{},current)).status,200)
 assert.equal((await call('/api/v2',{},current)).status,401)
})
test('Rate limit; recovery independent and single-use; rotation revokes all other devices',async()=>{
 const {login,account,call}=harness()
 const sid=cookie(await login())
 for(let i=0;i<5;i++)assert.equal((await login('wrong')).status,401)
 assert.equal((await login()).status,429)
 const reset={recovery:'preview-recovery',next:'preview-new-password'}
 const r=await account('recover',reset)
 assert.equal(r.status,200)
 assert.equal((await account('recover',reset)).status,401)
 assert.equal((await call('/api/v2',{},sid)).status,401)
 assert.equal((await login()).status,401)
 const next='another-preview-password'
 const change={username:'lexiezou',password:reset.next,next}
 assert.equal((await account('change',change)).status,401)
 assert.equal((await account('change',{...change,password:'bad'},cookie(r))).status,401)
 const changed=await account('change',change,cookie(r))
 assert.equal(changed.status,200)
 assert.equal((await call('/api/v2',{},cookie(r))).status,401)
 assert.equal((await login(next)).status,200)
 assert.equal((await account('recover',{...reset,recovery:(await r.json()).recovery})).status,401)
 assert.equal((await account('recover',{...reset,recovery:(await changed.json()).recovery})).status,200)
})
test('Cloud storage migration, draft, publication, old clients and concurrent writes',async()=>{
 const {env,call,login}=harness()
 const auth=cookie(await login())
 const value=process.env.FIXTURE?JSON.parse(readFileSync(process.env.FIXTURE)).groups:seed.map(g=>({...g,items:g.items.map(a=>a.slice(0,3))}))
 const rev='v1'
 env.store.set('links.json',{etag:rev,v:JSON.stringify(value)})
 let writes=0
 const put=env.BUCKET.put
 env.BUCKET.put=(...args)=>{writes++;return put(...args)}
 const api=(method='GET',body,authorization=auth,path='/api/v2')=>call(path,body,authorization,method)
 const first=await (await api()).json(),draft=copy(first.groups)
 assert.equal(writes,0);assert.deepEqual(first.published,first.groups)
 draft[0].name='Draft'
 const update={action:'save',rev,groups:draft}
 assert.equal((await api('PUT',update,'bad')).status,401)
 assert.equal((await api('PUT',update)).status,200)
 assert.equal((await api('PUT',update)).status,409)
 const daily=await (await api()).json()
 assert.deepEqual(daily.groups,draft);assert.deepEqual(daily.published,first.groups)
 assert.equal(daily.version,1)
 const old=await (await api('GET',undefined,'','/api/links')).json()
 assert.equal(old.groups[0].items[0].length,3)
 assert.equal(old.groups[0].name,first.groups[0].name)
 const release=await (await api('PUT',{action:'publish',rev:daily.rev})).json()
 assert.equal(release.version,2);assert.deepEqual(release.published,draft)
 assert.equal(writes,2)
})
test('Daily changes do not overwrite existing users or re-add deleted links after skipped versions',()=>{
 const p=init(),daily=copy(seed)
 daily[0].items.push(link('extra'))
 p.groups[0].items.splice(1,1)
 assert.deepEqual(M.merge(p,daily,1),p)
 const updated=M.merge(p,daily,5)
 assert(!M.item(updated.groups,'b'));assert(M.item(updated.groups,'extra'))
 assert.deepEqual(M.merge(updated,daily,5),updated)
})
test('Deleted personal URLs remain as local links when admin removes the original',()=>{
 const p=init(),next=copy(seed)
 p.groups[0].items[1][1]='https://personal.example/'
 next[0].items.splice(0,2)
 const v=M.merge(p,next,2)
 assert.equal(M.item(v.groups,'b')[1],'https://personal.example/')
 assert(!M.item(v.groups,'a'));assert(!M.item(v.base,'b'))
})
test('Pages has relative paths and only the expected extension',()=>{
 const html=readFileSync('dist/index.html','utf8')
 const guide=html.split('<dialog id="guide"')[1].split('</dialog>')[0]
 assert.match(guide,/<a href="\.\/launchpad-edge\.zip" download>下载 Edge 插件<\/a>/)
 assert.equal(guide.split('href="./Launchpad-Privacy.zip" download').length-1,1)
 assert.match(guide,/适合隔离环境.*手动同步/s)
 assert.doesNotMatch(guide,/共享同一文件夹/)
 assert(!guide.includes('href="edge://'))
 assert.match(guide,/管理扩展.*<button [^>]*id="copyEdge"[^>]*>复制扩展页地址<\/button>/)
 assert.equal(html.split('href="./launchpad-edge.zip"').length-1,1)
 assert(!html.includes('href="/'))
 assert(readFileSync('dist/launchpad-edge.zip').readUInt32LE()===0x04034b50)
 assert.equal(readFileSync('dist/edge-guide.png').toString('ascii',1,4),'PNG')
 assert.equal(readFileSync('extension/newtab.js','utf8').trim(),'location.replace("https://am-team-2026.github.io/launchpad/");')
})
test('Public metadata uses title, relative site icon and no query or credentials',async()=>{
 const original=globalThis.fetch,seen=[]
 const metadata=url=>app.fetch(new Request('https://test/api/metadata',{method:'POST',headers:{origin:'https://am-team-2026.github.io','content-type':'application/json'},body:JSON.stringify({url})}),{})
 try{
  globalThis.fetch=async(url,opts)=>{
   seen.push(url.href)
   assert.equal(opts.redirect,'manual')
   if(url.pathname==='/app/')return new Response('<html><head><title>Example &amp; Team</title><link href="../brand.png" rel="shortcut icon"></head>',{headers:{'content-type':'text/html'}})
   if(url.pathname==='/brand.png')return new Response('icon',{headers:{'content-type':'image/png'}})
   return new Response('',{status:404})
  }
  for(const u of ['https://localhost/','https://127.0.0.1/','https://[::1]/','https://foo:secret@example.org/','http://example.org/'])
   assert.equal((await metadata(u)).status,400)
  const v=await (await metadata('https://example.org/app/?private=1#token')).json()
  assert.equal(v.title,'Example &amp; Team')
  assert.match(v.icon,/^data:image\/png/)
  assert.deepEqual(seen,['https://example.org/app/','https://example.org/brand.png'])
  assert.deepEqual(await (await metadata('https://example.org/missing')).json(),{title:''})
 }finally{globalThis.fetch=original}
})
import {handle} from './supabase/functions/launchpad/handler.js'
test('Preflight, no public setup, and stable migration',async()=>{
 const {BUCKET}=mock()
 const origin='https://am-team-2026.github.io'
 const call=(path,method,body,source=origin)=>handle(new Request('https://example.org/functions/v1/launchpad/'+path,{method,body,headers:{origin:source}}),BUCKET)
 const opt=await call('api/v2','OPTIONS')
 assert.equal(opt.status,204)
 assert.equal(opt.headers.get('Access-Control-Allow-Origin'),origin)
 assert.equal((await call('initialize','POST','{}')).status,403)
 assert.equal((await call('api/v2','GET',undefined,'https://elsewhere')).status,403)
 const state=JSON.parse(readFileSync('supabase/migrations/20261218074000_launchpad.sql','utf8').split('$template$')[1])
 assert.equal(state.groups.flatMap(g=>g.items).length,18)
 await BUCKET.put('links.json',JSON.stringify(state),{onlyIf:{etagDoesNotMatch:'*'}})
 const v=await (await call('api/v2','GET')).json()
 assert.deepEqual(v.groups,state.groups)
 assert.deepEqual(v.published,state.published)
})

test('Theme initialization is allowed by the page CSP without unsafe inline scripts',async()=>{
 const {createHash}=await import('node:crypto')
 const html=readFileSync('dist/index.html','utf8')
 const init=html.match(/<script>(.*?)<\/script>/s)[1]
 const hash=createHash('sha256').update(init).digest('base64')
 assert.equal(html.match(/script-src [^;]*/)[0],"script-src 'self' 'sha256-"+hash+"'")
})

import {importLinks,resume,syncPersonal} from './web/bookmarks.js'
import {execFileSync} from 'node:child_process'
const bookmark=(name,url,path=[],folder=path.join('/'))=>({name,url,path,folder})
test('Packed Edge extension limits the bridge to Launchpad and requests bookmarks only on demand',()=>{
 const unpack=file=>execFileSync('unzip',['-p','dist/launchpad-edge.zip','launchpad-edge/'+file],{encoding:'utf8'})
 const manifest=JSON.parse(unpack('manifest.json'))
 assert.deepEqual(manifest.optional_permissions,['bookmarks'])
 assert.equal(manifest.permissions,undefined)
 assert.deepEqual(manifest.content_scripts[0].matches,['https://am-team-2026.github.io/launchpad/*'])
 for(const file of ['picker.html','picker.css','picker.js','bridge.js','newtab.html','newtab.js']){
  assert.equal(unpack(file),readFileSync('extension/'+file,'utf8'))
 }
 assert.match(unpack('picker.html'),/继续同步团队模板<input type="checkbox" role="switch" id="follow" autocomplete="off">/)
 assert.match(unpack('picker.js'),/chrome\.bookmarks\.getTree\(/)
 assert.doesNotMatch(unpack('picker.js'),/chrome\.bookmarks\.(create|remove|move|update)|\bfetch\(/)
 assert.match(readFileSync('dist/sw.js','utf8'),/'bookmarks.js'/)
})
test('Preview is isolated, resolves duplicate folder names, pins loose items, deduplicates per category',()=>{
 const p=init(),snapshot=copy(p),href='https://example.org/path?x=1#y'
 const links=[bookmark('Apple',href,['Work','Ads']),bookmark('Other',href,['Private','Ads']),
  bookmark('Duplicate',href,['Work','Ads']),bookmark('Top','https://top.example'),bookmark('Top copy','https://top.example/'),
  bookmark('internal','edge://settings'),bookmark('local','file:///tmp/foo'),bookmark('old','http://example.org'),
  bookmark('auth','https://user:password@example.org'),bookmark('bad','invalid')]
 const {state,added,duplicates,skipped}=importLinks(M,p,{links})
 assert.deepEqual([added,duplicates,skipped],[3,2,5])
 assert.equal(state.follow,false)
 assert.deepEqual(state.groups.map(g=>g.name),['常用','Work / Ads','Private / Ads'])
 assert.deepEqual(state.groups[1].items[0].slice(0,3),['Apple',href,''])
 assert(M.check(state))
 state.groups[1].items[0][0]='Edit'
 assert.deepEqual(p,snapshot)
 assert.throws(()=>importLinks(M,p,{links:links.slice(-5)}),/没有可新增/)
})
test('Merge retains local entries and handles 1000 HTTPS items and long names',()=>{
 const p=init(),url=p.groups[0].items[0][1]
 const links=[bookmark('Duplicate',url,['Store']),...Array.from({length:1000},(_,i)=>bookmark('a'.repeat(100),'https://bulk.example/'+i,['Store']))]
 const r=importLinks(M,p,{links,merge:true,follow:true})
 assert.equal(r.duplicates,1)
 assert.equal(r.state.groups[0].items.length,1003)
 assert.deepEqual(r.state.groups[0].items[0],p.groups[0].items[0])
 assert.equal(r.state.groups[0].items.at(-1)[0].length,60)
 assert(M.check(r.state))
 assert.equal(p.groups[0].items.length,3)
 assert.throws(()=>importLinks(M,p,{links:Array.from({length:257},(_,i)=>bookmark('link',url,[String(i)]))}),/容量/)
})
test('Paused sync, resume baseline and future additions to replaced categories survive later releases',()=>{
 const p=importLinks(M,init(),{links:[bookmark('Mine','https://mine.example',['Store'])]}).state
 const past=copy(seed)
 past[0].items.push(link('past'))
 assert.equal(syncPersonal(M,p,past,2),p)
 const start=resume(p,{published:past,version:2})
 assert.deepEqual(start.groups,p.groups)
 const next=copy(past)
 next[0].items.push(link('future'));next[1].items.push(link('elsewhere'))
 const after=syncPersonal(M,start,next,3)
 assert.equal(after.follow,true)
 assert.deepEqual(after.groups.map(g=>g.name),['Store','UA'])
 assert(!M.item(after.groups,'past')&&!M.item(after.groups,'d'))
 assert(M.item(after.groups,'future')&&M.item(after.groups,'elsewhere'))
 const again=copy(next)
 M.item(again,'future')[0]='updated'
 const updated=syncPersonal(M,after,again,5)
 assert.equal(M.item(updated.groups,'future')[0],'updated')
 assert.equal(M.all(updated.groups).length,3)
 assert(M.check(updated))
 assert.deepEqual(syncPersonal(M,init(),next,5),M.merge(init(),next,5))
})

import {mergePublished,pullTemplate} from './web/manual.js'
test('Privacy ZIP opens locally with optional access and no page injection',()=>{
 const unpack=file=>execFileSync('unzip',['-p','dist/Launchpad-Privacy.zip','Launchpad-Privacy/'+file],{encoding:'utf8'})
 const manifest=JSON.parse(unpack('manifest.json'))
 assert.equal(manifest.chrome_url_overrides.newtab,'index.html')
 for(const key of ['background','permissions','host_permissions','content_scripts','web_accessible_resources'])assert.equal(manifest[key],undefined)
 assert.deepEqual(manifest.optional_permissions,['bookmarks'])
 assert.deepEqual(manifest.optional_host_permissions,['https://rmnpsfblftorarjjjmxp.supabase.co/*'])
 assert.match(manifest.content_security_policy.extension_pages,/connect-src https:\/\/[^ ;]+\/api\/v2$/)
 for(const file of ['index.html','picker.html']){
  assert.match(unpack(file),/data-local/)
  assert.doesNotMatch(unpack(file),/href="[^"]+\.zip"/)
  assert.doesNotMatch(unpack(file),/<script>|src="https?:|继续同步团队模板/)
 }
 for(const file of ['manual.js','model.js','defaults.js','theme.js','app.js','bookmarks.js','picker.js'])assert.ok(unpack(file))
})
test('Manual pull needs consent and sends one credential-free GET without profile data',async()=>{
 const endpoint='https://example.org/service'
 const saved=globalThis.fetch,prior=globalThis.chrome
 let allowed=false,calls=0
 try{
  globalThis.chrome={permissions:{request:async({origins})=>{
   assert.deepEqual(origins,['https://example.org/*'])
   return allowed
  }}}
  globalThis.fetch=async(url,opts)=>{
   calls++
   assert.equal(url,endpoint+'/api/v2')
   assert.equal(opts.method??'GET','GET')
   assert.equal(opts.credentials,'omit')
   assert.equal(opts.redirect,'error')
   assert.equal(opts.referrerPolicy,'no-referrer')
   assert.equal(opts.body,undefined)
   assert.equal(opts.headers,undefined)
   return Response.json({version:2,published:seed})
  }
  await assert.rejects(pullTemplate(endpoint),/未授权/)
  assert.equal(calls,0)
  allowed=true
  assert.equal((await pullTemplate(endpoint)).version,2)
  assert.equal(calls,1)
 }finally{globalThis.fetch=saved;if(prior)globalThis.chrome=prior;else delete globalThis.chrome}
})
test('Manual merge respects offline edits, skips drafts and rejects rollbacks',()=>{
 const p=init(),published=copy(seed)
 p.follow=false
 p.groups[0].name='Local'
 published[0].items[0][0]='New'
 const merged=mergePublished(M,p,{published,version:1,groups:[]})
 assert.equal(merged.groups[0].name,'Local')
 assert.equal(merged.groups[0].items[0][0],'New')
 assert.deepEqual(p.base,seed)
 const next=mergePublished(M,merged,{published,version:3})
 assert.equal(next.version,3)
 assert.equal(mergePublished(M,next,{published,version:3}),next)
 assert.throws(()=>mergePublished(M,next,{version:2,published}),/较新/)
 assert.throws(()=>mergePublished(M,next,{version:4,published:[]}),/无效/)
})
