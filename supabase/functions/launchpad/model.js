export function model(icons){
 const clone=structuredClone
 const all=gs=>gs.flatMap(g=>g.items)
 const group=(gs,id)=>gs.find(g=>g.id===id)
 const owner=(gs,id)=>gs.find(g=>g.items.some(a=>a[3]===id))
 const item=(gs,id)=>owner(gs,id)?.items.find(a=>a[3]===id)
 const fresh=(groups,version)=>({format:'launchpad-v2',version,base:clone(groups),groups:clone(groups),conflicts:[]})
 const uid=()=>crypto.randomUUID()
 function migrate(gs){
  return gs.map(g=>({id:g.id,name:g.name,items:g.items.map((a,i)=>[...a.slice(0,3),a[3]||'legacy-'+g.id+'-'+i])}))
 }
 function valid(gs,personal=false){
  const text=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.length<=n
  const ids=new Set(['all'])
  function id(k){
   if(typeof k!=='string'||!/^[a-z0-9-]{1,64}$/.test(k)||ids.has(k))return false
   ids.add(k);return true
  }
  try{return Array.isArray(gs)&&gs.length>0&&gs.length<=(personal?256:32)&&gs.every(g=>
   id(g.id)&&text(g.name,30)&&Array.isArray(g.items)&&g.items.length<=(personal?2048:100)&&g.items.every(a=>{
    const u=new URL(a[1])
    return Array.isArray(a)&&a.length===4&&text(a[0],60)&&text(a[1],1024)&&u.protocol==='https:'&&!u.username&&!u.password&&typeof a[2]==='string'&&(a[2]===''||Object.hasOwn(icons,a[2])||/^data:image\/png;base64,[a-zA-Z0-9+/]{1,15000}={0,2}$/.test(a[2]))&&id(a[3])
   }))}catch{return false}
 }
 function check(p){
  return p?.format==='launchpad-v2'&&Number.isSafeInteger(p.version)&&p.version>=1&&valid(p.base)&&valid(p.groups,true)&&Array.isArray(p.conflicts)&&p.conflicts.every(id=>typeof id==='string'&&id.length<=64)
 }
 function insertByOrder(list,value,order,key){
  const index=order.indexOf(key(value))
  const after=list.findIndex(v=>order.indexOf(key(v))>index)
  list.splice(after<0?list.length:after,0,value)
 }
 // Follow template order unless the user reordered the common entries.
 function orderByDefault(list,prior,next,key){
  const live=new Set(list.map(key))
  const common=prior.filter(k=>live.has(k)&&next.includes(k))
  const ordered=list.map(key).filter(k=>common.includes(k))
  if(common.some((k,i)=>k!==ordered[i]))return
  const map=new Map(list.map(v=>[key(v),v]))
  const sorted=next.filter(k=>live.has(k)).map(k=>map.get(k))
  let i=0
  list.forEach((v,j)=>{if(next.includes(key(v)))list[j]=sorted[i++]})
 }
 function merge(p,next,version){
  if(version<=p.version)return p
  const prior=p.base,local=p.groups,groups=[],conflicts=new Set(p.conflicts)
  const byId=g=>g.id,byItem=a=>a[3]
  const index=gs=>new Map(gs.flatMap(g=>g.items.map(a=>[a[3],{g,a}])))
  const old=index(prior),newer=index(next),mine=index(local)
  for(const g of local){
   const before=group(prior,g.id),after=group(next,g.id)
   let name=g.name
   if(after&&before&&name===before.name)name=after.name
   groups.push({id:g.id,name,items:[]})
  }
  for(const g of next)if(!group(prior,g.id)&&!group(groups,g.id))
   insertByOrder(groups,{id:g.id,name:g.name,items:[]},next.map(byId),byId)
  // Absence of an old default from the personal list is a deletion, not a new entry.
  for(const [id,{g,a}] of mine){
   const prev=old.get(id),now=newer.get(id)
   const target=group(groups,g.id)
   if(!prev){target.items.push(clone(a));continue}
   const moved=prev.g.id!==g.id
   if(!now){
    if(moved||a.some((v,i)=>v!==prev.a[i]))target.items.push(clone(a))
    conflicts.delete(id);continue
   }
   const updated=a.map((v,i)=>v===prev.a[i]?now.a[i]:v)
   if(updated[1]===now.a[1])conflicts.delete(id)
   else if(prev.a[1]!==now.a[1])conflicts.add(id)
   const dest=moved?target:group(groups,now.g.id)
   if(dest)dest.items.push(updated)
   else if(a.some((v,i)=>v!==prev.a[i]))target.items.push(updated)
  }
  for(const [id,{g,a}] of newer){
   if(old.has(id)||mine.has(id))continue
   const target=group(groups,g.id)
   if(target)insertByOrder(target.items,clone(a),g.items.map(byItem),byItem)
  }
  for(const g of groups){
   const before=group(prior,g.id),after=group(next,g.id)
   if(before&&after)orderByDefault(g.items,before.items.map(byItem),after.items.map(byItem),byItem)
  }
  const kept=groups.filter(g=>{
   const before=group(prior,g.id)
   return !before||group(next,g.id)||g.items.length||before.name!==g.name
  })
  orderByDefault(kept,prior.map(byId),next.map(byId),byId)
  if(!kept.length)kept.push({id:uid(),name:'我的收藏',items:[]})
  return {format:p.format,version,base:clone(next),groups:kept,conflicts:[...conflicts].filter(id=>item(kept,id)&&item(next,id))}
 }
 function move(gs,from,index,to,pos,copy){
  const a=gs[from].items[index]
  if(copy)gs[to].items.splice(pos,0,[...a.slice(0,3),uid()])
  else{
   gs[from].items.splice(index,1)
   gs[to].items.splice(from===to&&pos>index?pos-1:pos,0,a)
  }
 }
 function resetItem(p,id){
  const defaults=owner(p.base,id)
  if(!defaults)return
  const old=owner(p.groups,id)
  if(old)old.items=old.items.filter(a=>a[3]!==id)
  let dest=group(p.groups,defaults.id)
  if(!dest){
   dest={...defaults,items:[]}
   insertByOrder(p.groups,dest,p.base.map(g=>g.id),g=>g.id)
  }
  insertByOrder(dest.items,clone(item(p.base,id)),defaults.items.map(a=>a[3]),a=>a[3])
  p.conflicts=p.conflicts.filter(k=>k!==id)
 }
 function resetGroup(p,id){
  const base=group(p.base,id)
  const ids=new Set(base.items.map(a=>a[3]))
  for(const g of p.groups)g.items=g.items.filter(a=>!ids.has(a[3]))
  const old=group(p.groups,id)
  const displaced=old?.items.filter(a=>item(p.base,a[3]))||[]
  if(old)Object.assign(old,clone(base))
  else insertByOrder(p.groups,clone(base),p.base.map(g=>g.id),g=>g.id)
  for(const a of displaced){
   const dest=group(p.groups,owner(p.base,a[3]).id)
   if(dest)dest.items.push(a)
   else old.items.push(a)
  }
  p.conflicts=p.conflicts.filter(k=>!ids.has(k))
 }
 return {migrate,valid,fresh,check,group,item,owner,merge,move,resetItem,resetGroup,all,uid}
}
