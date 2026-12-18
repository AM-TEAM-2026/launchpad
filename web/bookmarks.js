// Only the picker sees the full tree. Index and group the selected leaves locally.
const short=(text,max)=>text.slice(0,max).replace(/[\uD800-\uDBFF]$/,'')
export function importLinks(M,current,{links,merge,follow}){
 const groups=merge?structuredClone(current.groups):[]
 const folders=new Map(),names=new Map(),used=new Set()
 let skipped=0,duplicates=0,added=0
 for(const {url,name,path,folder} of links){
  let u
  try{u=new URL(url)}catch{skipped++;continue}
  if(u.protocol!=='https:'||u.username||u.password||u.href.length>1024){skipped++;continue}
  const key=path.length?folder:null
  if(!folders.has(key)){
   const title=path.at(-1)?.trim()||'常用'
   names.set(title,(names.get(title)||0)+1)
   folders.set(key,{title,path,items:[]})
  }
  folders.get(key).items.push([short(name?.trim()||u.hostname,60),u.href,'',M.uid()])
 }
 const ordered=[...folders.values()]
 if(folders.has(null))ordered.unshift(...ordered.splice(ordered.indexOf(folders.get(null)),1))
 for(const {title,path,items} of ordered){
  const prefix=names.get(title)>1&&path.length>1?path.at(-2)+' / ':''
  const base=short(prefix+title,30)
  let label=base
  for(let n=2;used.has(label);n++){
   const suffix=' ('+n+')'
   label=short(base,30-suffix.length)+suffix
  }
  used.add(label)
  let target=groups.find(g=>g.name===label)
  if(!target){target={id:M.uid(),name:label,items:[]};groups.push(target)}
  if(!path.length)groups.unshift(...groups.splice(groups.indexOf(target),1))
  const seen=new Set(target.items.map(a=>new URL(a[1]).href))
  for(const item of items){
   if(seen.has(item[1])){duplicates++;continue}
   target.items.push(item);seen.add(item[1]);added++
  }
 }
 if(!added)throw Error('没有可新增的书签。跳过 '+skipped+' 条，重复 '+duplicates+' 条。')
 if(!M.valid(groups,true))throw Error('超出容量，请分组选择。最多 256 个分类，每类 2048 条。')
 const state={...current,groups,conflicts:merge?[...current.conflicts]:[],follow:!!follow}
 return {state,added,duplicates,skipped,merge:!!merge}
}

export function resume(personal,team){
 // Rebase without applying releases from the paused period.
 return {...personal,base:structuredClone(team.published),version:team.version,conflicts:[],follow:true}
}
export function syncPersonal(M,p,next,version){
 if(p.follow===false||version<=p.version)return p
 if(p.follow!==true)return M.merge(p,next,version)
 const priorIds=new Set(M.all(p.base).map(i=>i[3]))
 const merged=M.merge(p,next,version)
 merged.follow=true
 // Overwrite imports have local category IDs. Route future additions to a
 // unique matching category, or create just the missing delta, never backfill.
 for(const g of next){
  if(M.group(merged.groups,g.id))continue
  const additions=g.items.filter(a=>!priorIds.has(a[3])&&!M.item(merged.groups,a[3]))
  if(!additions.length)continue
  const matches=merged.groups.filter(local=>local.name===g.name)
  let dest=matches.length===1?matches[0]:null
  if(!dest){dest={id:g.id,name:g.name,items:[]};merged.groups.push(dest)}
  for(const item of additions){
   if(!dest.items.some(a=>a[1]===item[1]))dest.items.push(structuredClone(item))
  }
 }
 return merged
}
