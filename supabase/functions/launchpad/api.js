import {initial,icons} from './defaults.js'
import {model} from './model.js'
export {model}
export const origin='https://am-team-2026.github.io'
const days30=30*86400
export const authObject='private/launchpad-account-v1.json'
const enc=new TextEncoder()
const randomSecret=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('')
const hex=buf=>Array.from(new Uint8Array(buf),v=>v.toString(16).padStart(2,'0')).join('')
const sha=async value=>hex(await crypto.subtle.digest('SHA-256',enc.encode(value)))
function equal(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false
 let diff=0
 for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i)
 return diff===0
}
async function passwordHash(password,salt,pepper){
 const key=await crypto.subtle.importKey('raw',enc.encode(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const input=await crypto.subtle.sign('HMAC',key,enc.encode(password))
 const base=await crypto.subtle.importKey('raw',input,'PBKDF2',false,['deriveBits'])
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt:enc.encode(salt)},base,256))
}
function sameSite(req){
 return req.headers.get('Origin')===origin&&req.headers.get('Content-Type')?.split(';')[0]==='application/json'
}
async function sessionId(req){
 const raw=req.headers.get('X-Launchpad-Session')||''
 return /^[a-f0-9]{64}$/.test(raw)?sha(raw):null
}
function sessionReply(token='',info={}){
 const response=json(info)
 response.headers.set('X-Launchpad-Session',token)
 return response
}
async function authorized(req,env){
 const id=await sessionId(req)
 if(!id)return false
 const file=await env.BUCKET.get(authObject)
 return !!file&&(await file.json()).sessions.some(s=>s.until>Date.now()&&equal(s.id,id))
}
async function account(req,env,path){
 if(path==='/api/account/status'&&req.method==='GET')return json({active:await authorized(req,env)})
 if(req.method!=='POST'||!sameSite(req))return json({error:'请求来源无效'},403)
 const action=path.slice('/api/account/'.length)
 if(!['login','logout','change','recover'].includes(action))return json({},404)
 const body=await req.text()
 if(body.length>4096)return json({},413)
 let details
 try{details=JSON.parse(body)}catch{return json({},400)}
 if(!details||!env.pepper)return json({error:'管理员服务暂不可用'},503)
 const seed={pepper:env.pepper}
 const {username,password,recovery,next}=details
 const sid=await sessionId(req)
 const now=Date.now(),reset=action==='recover',change=action==='change'
 const ip=await sha(seed.pepper+':'+(req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'unknown'))
 const deny=()=>json({error:'用户名、密码或恢复码不正确'},401)
 if((change||reset)&&(typeof next!=='string'||next.length<14||next.length>128||!next.trim()||next===password))
  return json({error:'请使用 14 至 128 位的新密码。'},400)
 for(let retry=0;retry<4;retry++){
  const file=await env.BUCKET.get(authObject)
  if(!file)return json({error:'管理员尚未初始化'},503)
  const state=await file.json()
  const save=()=>env.BUCKET.put(authObject,JSON.stringify(state),{onlyIf:{etagMatches:file.etag}})
  state.sessions=state.sessions.filter(s=>s.until>now)
  if(action==='logout'){
   if(!state.sessions.some(s=>s.id===sid))return sessionReply()
   state.sessions=state.sessions.filter(s=>s.id!==sid)
   if(await save())return sessionReply()
   continue
  }
  if(change&&!state.sessions.some(s=>s.id===sid))return json({error:'登录已过期，请重新登录'},401)
  state.failures=state.failures.filter(f=>now-f.time<900000)
  const attempts=state.failures.filter(f=>f.reset===reset)
  if(attempts.length>=30||attempts.filter(f=>f.ip===ip).length>=5)
   return json({error:'尝试次数过多，请 15 分钟后重试。'},429)
  const correct=reset
   ?typeof recovery==='string'&&equal(await sha(recovery.trim()),state.recovery)
   :username==='lexiezou'&&typeof password==='string'&&password.length<=128&&equal(await passwordHash(password,state.salt,seed.pepper),state.hash)
  if(!correct){
   state.failures.push({time:now,ip,reset})
   if(await save())return deny()
   continue
  }
  const info={active:true}
  if(change||reset){
   state.salt=randomSecret()
   state.hash=await passwordHash(next,state.salt,seed.pepper)
   info.recovery=randomSecret()
   state.recovery=await sha(info.recovery)
   state.sessions=[]
   state.failures=[]
  }
  state.failures=state.failures.filter(f=>f.ip!==ip||f.reset!==reset)
  const token=randomSecret()
  state.sessions.push({id:await sha(token),until:now+days30*1000})
  state.sessions=state.sessions.slice(-32)
  if(await save())return sessionReply(token,info)
 }
 return json({error:'登录状态有变化，请重试'},409)
}
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
// Public HTML only. Never forward cookies, credentials, query strings or fragments.
function publicPage(raw,base){
 const u=new URL(raw,base)
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>2048||
   !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(u.hostname)||
   /\.(localhost|local|internal|arpa|lan|home|invalid|test|onion)$/i.test(u.hostname))throw Error()
 u.search='';u.hash=''
 return u
}
async function readPublic(url,image,signal){
 for(let i=0;i<4;i++){
  const res=await fetch(url,{redirect:'manual',signal,headers:{Accept:image?'image/*':'text/html'}})
  if(res.status>=300&&res.status<400&&res.headers.has('Location')){
   await res.body?.cancel()
   url=publicPage(res.headers.get('Location'),url);continue
  }
  const type=res.headers.get('content-type')?.split(';')[0].toLowerCase()||''
  if(!res.ok||!res.body||(image?!/^image\/(png|jpeg|webp|gif|x-icon|vnd.microsoft.icon|svg\+xml|avif|ico)$/.test(type):!['text/html','application/xhtml+xml'].includes(type))){
   await res.body?.cancel();throw Error()
  }
  const reader=res.body.getReader(),buf=new Uint8Array(196608)
  let n=0
  try{
   while(n<buf.length){
    const {done,value}=await reader.read()
    if(done)break
    const part=value.subarray(0,buf.length-n)
    buf.set(part,n);n+=part.length
    if(!image&&/<\/head>/i.test(new TextDecoder().decode(buf.subarray(Math.max(0,n-part.length-10),n))))break
   }
  }finally{await reader.cancel()}
  if(image){
   if(n===buf.length||!n)throw Error()
   let binary=''
   for(let k=0;k<n;k+=8192)binary+=String.fromCharCode(...buf.subarray(k,Math.min(n,k+8192)))
   return 'data:'+type+';base64,'+btoa(binary)
  }
  return {url,html:new TextDecoder().decode(buf.subarray(0,n))}
 }
 throw Error()
}
export function extractHead(html){
 const head=html.split(/<\/head\s*>/i)[0].replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
 const title=head.match(/<title\b[^>]*>([^<]{1,2048})<\/title\s*>/i)?.[1].trim().replace(/\s+/g,' ')||''
 const links=[]
 for(const [tag] of head.matchAll(/<link\s[^>]{1,4096}>/gi)){
  const attrs=Object.fromEntries([...tag.matchAll(/\s(rel|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)].map(m=>[m[1].toLowerCase(),m[2]||m[3]||m[4]]))
  if(attrs.href&&/(^|\s)(icon|apple-touch-icon(?:-precomposed)?)(\s|$)/i.test(attrs.rel))links.push(attrs.href)
 }
 return {title,links}
}
async function metadata(req){
 if(req.method!=='POST'||!sameSite(req))return json({},403)
 let url
 try{
  const body=await req.text()
  if(body.length>3000)throw Error()
  url=publicPage(JSON.parse(body).url)
  if(url.hostname===new URL(req.url).hostname)throw Error()
 }catch{return json({},400)}
 let title='',links=[],base=url
 const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),5500)
 try{
  try{
   const page=await readPublic(url,false,abort.signal)
   base=page.url
   ;({title,links}=extractHead(page.html))
  }catch{}
  const candidates=new Set()
  for(const href of [...links.slice(0,2),'/favicon.ico']){
   try{candidates.add(publicPage(href,base).href)}catch{}
  }
  for(const href of candidates){
   try{return json({title,icon:await readPublic(new URL(href),true,abort.signal)})}catch{}
  }
  return json({title})
 }finally{clearTimeout(timeout)}
}
export default{async fetch(req,env){
 const path=new URL(req.url).pathname.replace(/^.*?\/launchpad(?=\/api\/)/,'')
 if(path==='/api/metadata')return metadata(req)
 if(path.startsWith('/api/account/'))return account(req,env,path)
 if(path==='/api/links'||path==='/api/v2'){
  const legacy=path==='/api/links',admin=req.method!=='GET'
  if(admin&&(!sameSite(req)||!await authorized(req,env)))return json({error:'登录已过期，请重新登录'},401)
  if(legacy&&admin)return json({error:'请刷新页面后使用新版管理功能'},409)
  const file=await env.BUCKET.get('links.json')
  const raw=file?await file.json():initial
  const {migrate,valid}=model(icons)
  const state=Array.isArray(raw)?{groups:migrate(raw),published:migrate(raw),version:1}:raw
  const rev=file?.etag||'initial'
  if(legacy)return json({groups:state.published.map(g=>({...g,items:g.items.map(a=>a.slice(0,3))})),rev:'published-'+state.version})
  if(!admin||req.method==='POST')return json({...state,rev})
  if(req.method!=='PUT')return json({},405)
  const body=await req.text()
  if(body.length>350000)return json({error:'模板过大'},413)
  let data
  try{data=JSON.parse(body)}catch{return json({},400)}
  const conflict=()=>json({error:'模板已被修改，请重新打开管理模板后再试。'},409)
  if(data.rev!==rev)return conflict()
  if(data.action==='save'&&valid(data.groups))state.groups=data.groups
  else if(data.action==='publish'){state.published=state.groups;state.version++}
  else return json({error:'请检查名称、网址和分类数量。'},400)
  const obj=await env.BUCKET.put('links.json',JSON.stringify(state),{onlyIf:file?{etagMatches:rev}:{etagDoesNotMatch:'*'}})
  return obj?json({...state,rev:obj.etag}):conflict()
 }
 return json({},404)
}}
