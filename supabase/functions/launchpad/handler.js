import api,{origin,authObject} from './api.js'
import {proof} from './bootstrap.js'

// Only the Edge Function accesses these two rows. PostgREST conditional PATCH
// provides the same compare-and-swap semantics as the previous ETags.
export function database(base,key){
 const endpoint=new URL('/rest/v1/launchpad_documents',base)
 const headers={apikey:key,Authorization:'Bearer '+key,'content-type':'application/json',Prefer:'return=representation'}
 function row(name,revision){
  const url=new URL(endpoint)
  url.searchParams.set('name','eq.'+name)
  if(revision)url.searchParams.set('revision','eq.'+revision)
  return url
 }
 return {
  async get(name){
   const r=await fetch(row(name),{headers})
   if(!r.ok)throw Error('storage read unavailable')
   const [record]=await r.json()
   return record?{etag:record.revision,json:async()=>record.value}:null
  },
  async put(name,body,{onlyIf}){
   const revision=crypto.randomUUID(),value=JSON.parse(body)
   const update=onlyIf.etagMatches
   if(!update&&onlyIf.etagDoesNotMatch!=='*')throw Error('missing revision')
   const r=await fetch(update?row(name,update):endpoint,{headers,method:update?'PATCH':'POST',body:JSON.stringify({name,value,revision})})
   if(r.status===409)return null
   if(!r.ok)throw Error('storage write unavailable')
   return (await r.json()).length?{etag:revision}:null
  }
 }
}
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-Launchpad-Session','Access-Control-Expose-Headers':'X-Launchpad-Session','Access-Control-Max-Age':'600','Cache-Control':'no-store','Vary':'Origin'}
const response=(status,obj)=>Response.json(obj,{status,headers:cors})
export async function handle(req,store){
 const from=req.headers.get('Origin')
 if(from&&from!==origin)return response(403,{error:'来源无效'})
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors})
 const path=new URL(req.url).pathname
 try{
  // A high entropy one-time initialization capability. Only the digest is
  // committed. No existing account can be overwritten with this endpoint.
  if(path.endsWith('/initialize')&&req.method==='POST'){
   const {token,hash,salt,recovery,pepper}=await req.json()
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),v=>v.toString(16).padStart(2,'0')).join('')
   if(proof!==digest||![hash,salt,recovery,pepper].every(x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)))return response(403,{})
   const ok=await store.put(authObject,JSON.stringify({hash,salt,recovery,pepper,sessions:[],failures:[]}),{onlyIf:{etagDoesNotMatch:'*'}})
   return response(ok?201:409,{created:!!ok})
  }
  let pepper
  if(path.includes('/api/account/')&&req.method==='POST')pepper=(await (await store.get(authObject))?.json())?.pepper
  const result=await api.fetch(req,{BUCKET:store,pepper})
  for(const [k,v] of Object.entries(cors))result.headers.set(k,v)
  return result
 }catch{return response(503,{error:'服务暂不可用，请稍后重试。'})}
}
