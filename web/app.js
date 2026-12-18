import {importLinks,resume,syncPersonal} from './bookmarks.js'
import {model} from './model.js'
import {initial,icons} from './defaults.js'
import {pullTemplate,mergePublished} from './manual.js'
function client(){
 const local=location.protocol==='chrome-extension:'||document.documentElement.hasAttribute('data-local')
 const searchKey='launchpad.hideSearch'
 function showSearch(){$('#search').hidden=local&&read(searchKey)==='1'}
 const $=s=>document.querySelector(s), make=(tag,cls='',txt='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=txt;return n}
 function tick(){const now=new Date();$('time').textContent=now.toTimeString().slice(0,5);$('#date').textContent=now.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'})}
 tick();setInterval(tick,10000)
 const paths={
 store:'M4 8h16l1 13H3L4 8ZM8 10V7a4 4 0 0 1 8 0v3',
 ua:'M3 9v6h4l13 5V4L7 9H3ZM7 9v6l2 6h4l-2-5',
 iaa:'M4 20v-6m6 6V9m6 11v-7m5 7V4M3 10l6-6 6 4 6-6',
 pay:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM2 10h20M6 15h4'}
 const button=(name,fn,cls='')=>{const b=make('button',cls,name);b.onclick=fn;return b}
 const read=k=>{try{return localStorage.getItem(k)}catch{}}
 function keep(k,v){try{localStorage.setItem(k,v)}catch{}}
 showSearch()
 const themeKey='launchpad.theme',themeButton=$('#theme'),systemTheme=matchMedia('(prefers-color-scheme: dark)')
 let preference=read(themeKey)
 function applyTheme(){
  const dark=preference==='dark'||(preference!=='light'&&systemTheme.matches)
  document.documentElement.dataset.theme=dark?'dark':'light'
  themeButton.title=dark?'切换到浅色模式':'切换到深色模式'
  themeButton.setAttribute('aria-label',themeButton.title)
 }
 themeButton.onclick=()=>{
  preference=document.documentElement.dataset.theme==='dark'?'light':'dark'
  keep(themeKey,preference)
  applyTheme()
 }
 systemTheme.addEventListener('change',applyTheme)
 window.addEventListener('storage',e=>{
  if(e.key===themeKey||e.key===null){preference=read(themeKey);applyTheme()}
 })
 applyTheme()
 const endpoint='https://rmnpsfblftorarjjjmxp.supabase.co/functions/v1/launchpad'
 const storage='launchpad.admin.session'
 async function request(path,opts){
  if(local)throw Error('本地模式不支持此请求。')
  const headers=new Headers(opts.headers)
  const session=read(storage)
  if(session&&path!=='/api/metadata'&&(opts.method!=='GET'||path.includes('/account/')))headers.set('X-Launchpad-Session',session)
  const res=await fetch(endpoint+path,{...opts,credentials:'omit',redirect:'error',headers})
  const fresh=res.headers.get('X-Launchpad-Session')
  if(fresh)keep(storage,fresh)
  else if(path==='/api/account/logout'&&res.ok)keep(storage,'')
  return res
 }
 const M=model(icons),clone=structuredClone
 const dialog=$('dialog'),box=$('#content'),err=$('#error')
 const storageKey='launchpad.personal.v2',cacheKey='launchpad.defaults.v2'
 function parse(k){try{return JSON.parse(read(k))}catch{return null}}
 const old=null
 let cloud=parse(cacheKey),personal=parse(storageKey),signedIn=false,mode='',draft,busy=false,stale=false
 let selected=read('launchpad.active')||'all',timeout,dragCancel,editSnapshot
 const fallback=M.migrate(initial)
 if(!M.check(personal))personal=null
 if(!cloud?.published||!M.valid(cloud.groups)||!M.valid(cloud.published))cloud=null
 function notice(message){
  $('#notice').textContent=message
  clearTimeout(timeout);timeout=setTimeout(()=>$('#notice').textContent='',3600)
 }
 function persist(p){
  if(!M.check(p))throw Error('配置无效，请检查名称、网址或分类数量。')
  const serialized=JSON.stringify(p)
  try{localStorage.setItem(storageKey,serialized)}catch{throw Error('本地存储不可用，请检查浏览器存储设置。')}
  personal=p
 }
 function sync(v){
  cloud=v;keep(cacheKey,JSON.stringify(v))
  let next=personal
  if(!next)next=M.fresh(old?.groups?v.published:v.groups,v.version)
  else next=syncPersonal(M,next,v.published,v.version)
  if(next!==personal){
   try{persist(next)}catch(e){personal=next;notice(e.message)}
  }
 }
 if(local){
  if(!personal){
   personal=M.fresh(fallback,1)
   try{persist(personal)}catch(e){notice(e.message)}
  }
 }else if(cloud)sync(cloud)
 async function api(method='GET',payload){
  const r=await request('/api/v2',{method,headers:method==='GET'?{}:{'Content-Type':'application/json'},body:payload&&JSON.stringify(payload),cache:'no-store'})
  const v=await r.json()
  if(r.status===401)signedIn=false
  if(!r.ok)throw Error(v.error||'无法加载模板，请稍后重试。')
  return v
 }
 let requestId=0
 async function refresh(){
  if(local||mode||busy||dialog.open)return
  const n=++requestId
  try{
   const v=await api()
   if(n!==requestId||mode||busy||dialog.open)return
   if(!personal||v.rev!==cloud?.rev){sync(v);render()}
  }catch{if(!personal)notice('无法连接团队模板，请联网后重试。')}
 }
 if(!local){
  setInterval(refresh,300000)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
 }
 window.addEventListener('storage',e=>{
  if(e.key===searchKey)showSearch()
  if(e.key!==storageKey)return
  if(mode||dialog.open){stale=true;return}
  requestId++
  const saved=parse(storageKey)
  if(M.check(saved)){personal=saved;render();refresh()}
 })
 $('#search').onsubmit=e=>{
  e.preventDefault()
  if($('#search').hidden)return
  const input=$('#search input'),query=input.value.trim()
  if(!query){input.focus();return}
  const target=new URL('https://www.google.com/search')
  target.searchParams.set('q',query)
  location.assign(target.href)
 }
 const guide=$('#guide')
 $('#help').onclick=()=>{$('#edgeStatus').textContent='';guide.showModal();guide.scrollTop=0}
 $('#guideClose').onclick=()=>guide.close()
 $('#copyEdge').onclick=async()=>{
  const address='edge://extensions/',status=$('#edgeStatus')
  try{
   await navigator.clipboard.writeText(address)
   status.textContent='已复制，请粘贴到 Edge 地址栏并回车。'
  }catch{
   const code=make('code','',address)
   status.replaceChildren('请手动复制地址到 Edge 地址栏并回车：',code)
   window.getSelection()?.selectAllChildren(code)
  }
 }
 function panel(title,compact=false){
  dialog.classList.remove('batch')
  dialog.classList.toggle('settings',compact)
  $('h3').textContent=title;box.replaceChildren();err.textContent=''
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
 }
 function field(label,value='',type='text'){
  const el=make('input'),l=make('label','',label)
  el.type=type;el.value=value;l.append(el);box.append(l);return el
 }
 function actions(...buttons){const a=make('div','actions');a.append(...buttons);box.append(a)}
 function option(name,fn,desc=''){
  const b=button('',fn,'option')
  b.append(make('span','',name),make('small','',desc));box.append(b)
 }
 function close(){dialog.close()}
 $('#close').onclick=close
 dialog.onclose=()=>{if(!dialog.open)box.replaceChildren();if(!mode&&stale){stale=false;personal=parse(storageKey);render();refresh()}}
 function begin(which){
  if(!personal){notice('请联网加载模板后再编辑');refresh();return}
  requestId++
  mode=which
  editSnapshot=read(storageKey)
  draft=which==='admin'?{groups:clone(cloud.groups),rev:cloud.rev}:clone(personal)
  close();render()
 }
 function finish(){
  draft=null;mode='';stale=false
  const saved=parse(storageKey)
  if(M.check(saved))personal=saved
  render();refresh()
 }
 async function commit(){
  if(busy)return
  if(mode==='personal'){
   try{
    if(stale||read(storageKey)!==editSnapshot)throw Error('另一个标签页已更新配置，请取消后重新编辑。')
    persist(draft);finish();notice('已保存到当前浏览器配置')
   }catch(e){notice(e.message)}
   return
  }
  if(!signedIn){login(()=>{close();commit()});return}
  busy=true;render()
  try{
   const v=await api('PUT',{action:'save',rev:draft.rev,groups:draft.groups})
   sync(v);finish();notice('模板已保存，现有用户尚未同步')
  }catch(e){notice(e.message)}
  finally{busy=false;render()}
 }
 function controls(){
  const c=$('#controls'),bar=$('#editbar')
  c.replaceChildren();bar.replaceChildren();bar.hidden=!mode
  $('#manage').hidden=!!mode;$('nav').hidden=!!mode
  document.body.toggleAttribute('data-edit',!!mode)
  if(!mode){c.append(button('编辑',()=>begin('personal')));return}
  const admin=mode==='admin'
  c.append(button('取消',finish),button(busy?'保存中…':admin?'保存模板':'完成',commit,'primary'))
  const info=make('div')
  info.append(make('strong','',admin?'编辑团队默认模板':'编辑个人导航'),make('p','',admin?'保存仅影响新用户，发布后同步给所有人。':'拖动手柄排序或跨分类移动，按住 Option 拖动可复制。'))
  const tools=make('div','actions')
  tools.append(button('批量编辑',()=>batchEdit(),'secondary'),button('＋ 添加分类',()=>edit(-1),'secondary'))
  bar.append(info,tools)
  for(const el of [...c.children,...tools.children])el.disabled=busy
 }
 function render(){
  dragCancel?.()
  controls()
  const groups=draft?.groups||personal?.groups||old?.groups||fallback
  const tabs=$('.tabs'),grid=$('#groups')
  const active=mode||!M.group(groups,selected)?'all':selected
  tabs.replaceChildren();grid.replaceChildren()
  grid.classList.toggle('single',active!=='all');grid.classList.toggle('editing',!!mode)
  if(!mode)for(const g of [{id:'all',name:'All'},...groups]){
   const b=button(g.name,()=>{selected=g.id;keep('launchpad.active',selected);render()})
   b.setAttribute('aria-pressed',active===g.id);tabs.append(b)
   if(active===g.id)$('nav').scrollLeft=Math.max(0,b.offsetLeft-65)
  }
  groups.forEach((g,i)=>{
   if(active!=='all'&&g.id!==active)return
   const section=make('section'),h=make('h2'),ico=make('span','symbol'),links=make('div','links')
   section.dataset.group=i
   ico.style.color=({store:'#2474f0',ua:'#8052df',iaa:'#059e87',pay:'#ed8125'})[g.id]||'#4584ca'
   ico.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.85"><path d="'+(Object.hasOwn(paths,g.id)?paths[g.id]:paths.store)+'"/></svg>'
   h.append(ico,mode?button(g.name,()=>edit(i),'editname'):document.createTextNode(g.name),make('span','count',g.items.length))
   if(mode)h.append(grip(g.name,i))
   section.append(h,links);grid.append(section)
   g.items.forEach(([name,url,id,k],j)=>{
    const a=make(mode?'div':'a','row'),logo=make('span','logo')
    drawIcon(logo,id,name,groups===fallback?null:url)
    a.append(logo)
    if(mode){
     const b=button(name,()=>edit(i,j),'editname')
     if(draft.conflicts?.includes(k))b.append(make('small','','默认网址已更新'))
     a.append(b,grip(name,i,j))
    }else{
     a.href=url;a.title=new URL(url).hostname;a.rel='noreferrer';a.append(document.createTextNode(name))
    }
    links.append(a)
   })
   if(mode)section.append(button('＋ 添加入口',()=>edit(i,-1),'add'))
  })
 }
 function grip(name,i,j){
  const handle=make('button','grip'),cat=j===undefined
  handle.disabled=busy
  handle.title=cat?'拖动分类':'拖动移动，按住 Option 复制'
  handle.setAttribute('aria-label','拖动'+name+'，也可用方向键排序')
  handle.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'+[5,12,19].map(y=>'<circle cx="8.5" cy="'+y+'" r="2"/><circle cx="15.5" cy="'+y+'" r="2"/>').join('')+'</svg>'
  function apply(to,pos,copy,keyboard){
   const gs=draft.groups
   if(cat){
    if(to===i)return
    gs.splice(to,0,...gs.splice(i,1))
   }else{
    if(to===i&&!copy&&(pos===j||pos===j+1))return
    M.move(gs,i,j,to,pos,copy)
    if(to===i&&pos>j&&!copy)pos--
   }
   render()
   if(keyboard){
    const section=$('#groups').children[to]
    const focus=cat?section.querySelector('h2 .grip'):section.querySelectorAll('.row .grip')[pos]
    focus?.focus()
   }
  }
  handle.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)||dragCancel)return
   e.preventDefault()
   const step=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1,gs=draft.groups
   if(cat||['ArrowLeft','ArrowRight'].includes(e.key)){
    if(gs[i+step])apply(i+step,gs[i+step].items.length,e.altKey,true)
   }else if(gs[i].items[j+step])apply(i,step<0?j-1:j+2,e.altKey,true)
  }
  handle.onpointerdown=start=>{
   if(!start.isPrimary||start.button!==0||dragCancel||busy)return
   start.preventDefault()
   const id=start.pointerId,source=handle.closest(cat?'section':'.row')
   const controller=new AbortController()
   const on=(el,type,fn)=>el.addEventListener(type,fn,{signal:controller.signal})
   let x=start.clientX,y=start.clientY,alt=start.altKey,ghost,frame,target,marker,destination
   function clear(){
    marker?.classList.remove('before','after')
    destination?.classList.remove('drop')
    target=null
   }
   function update(){
    clear()
    Object.assign(ghost.style,{left:Math.max(5,Math.min(x-ghost.offsetWidth+16,innerWidth-ghost.offsetWidth-5))+'px',top:y-24+'px'})
    ghost.classList.toggle('copy',alt&&!cat)
    const card=document.elementFromPoint(x,y)?.closest('#groups section')
    if(!card)return
    const to=Number(card.dataset.group)
    destination=card;card.classList.add('drop')
    if(cat){target=[to,0];return}
    const rows=[...card.querySelectorAll('.row')]
    let pos=rows.findIndex(r=>{const rect=r.getBoundingClientRect();return y<rect.top+rect.height/2})
    if(pos<0)pos=rows.length
    marker=rows[pos]||rows.at(-1)||card.querySelector('h2')
    marker.classList.add(rows[pos]?'before':'after')
    target=[to,pos]
   }
   function tick(){
    if(y<50||y>innerHeight-50){window.scrollBy(0,y<50?-12:12);update()}
    frame=requestAnimationFrame(tick)
   }
   function stop(commit=false){
    controller.abort();cancelAnimationFrame(frame)
    if(handle.hasPointerCapture(id))handle.releasePointerCapture(id)
    ghost?.remove();source.classList.remove('moving');document.body.classList.remove('dragging')
    const final=target;clear();dragCancel=null
    if(commit&&final)apply(...final,alt,false)
   }
   dragCancel=()=>stop()
   handle.setPointerCapture(id)
   on(handle,'pointermove',e=>{
    if(e.pointerId!==id)return
    x=e.clientX;y=e.clientY;alt=e.altKey
    if(!ghost){
     if(Math.hypot(x-start.clientX,y-start.clientY)<4)return
     ghost=make('div','ghost',name);ghost.style.width=Math.min(260,innerWidth-10)+'px'
     document.body.append(ghost);source.classList.add('moving');document.body.classList.add('dragging')
     frame=requestAnimationFrame(tick)
    }
    update()
   })
   on(window,'keydown',e=>{if(e.key==='Escape')stop();else if(ghost){alt=e.altKey;update()}})
   on(window,'keyup',e=>{if(ghost){alt=e.altKey;update()}})
   on(handle,'pointerup',e=>{if(e.pointerId===id){if(ghost){x=e.clientX;y=e.clientY;alt=e.altKey;update()}stop(true)}})
   on(handle,'pointercancel',dragCancel);on(handle,'lostpointercapture',dragCancel);on(window,'blur',dragCancel)
  }
  return handle
 }
 const knownSites=initial.flatMap(g=>g.items)
 function localSite(url){
  try{
   const u=new URL(url)
   const matches=knownSites.filter(a=>new URL(a[1]).origin===u.origin)
   return matches.find(a=>new URL(a[1]).pathname===u.pathname)||matches[0]
  }catch{return null}
 }
 const iconJobs=new Map(),queueIcon=lookupQueue()
 const iconCache=!local&&'caches' in window?caches.open('launchpad-logos-v1').catch(()=>null):null
 function websiteIcon(origin){
  if(iconJobs.has(origin))return iconJobs.get(origin)
  async function load(){
   const cache=await iconCache
   const key=new URL('./logos/'+new URL(origin).hostname,location.href)
   const saved=await cache?.match(key).then(r=>r?.json()).catch(()=>null)
   if(saved?.until>Date.now()||!navigator.onLine)return saved?.data
   let data=saved?.data||'',ttl=3600000
   try{
    const r=await request('/api/metadata',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:origin+'/'}),signal:AbortSignal.timeout(8000)})
    if(r.ok){
     const v=await r.json()
     if(v.icon)data=await smallIcon(v.icon)
     ttl=v.icon?30*86400000:86400000
    }
   }catch{}
   await cache?.put(key,Response.json({data,until:Date.now()+ttl})).catch(()=>{})
   return data
  }
  const job=new Promise(resolve=>queueIcon(async()=>{
   try{resolve(await (navigator.locks?navigator.locks.request('launchpad.logo.'+origin,load):load()))}
   catch{resolve('')}
  }))
  iconJobs.set(origin,job)
  return job
 }
 function drawIcon(logo,id,name,url){
  const token=Symbol()
  logo.renderToken=token
  const fallback=()=>logo.textContent=Array.from(name.trim())[0]?.toUpperCase()||'A'
  function paint(src){
   if(!src){fallback();return}
   const img=new Image()
   img.alt='';img.onerror=()=>{if(img.parentNode===logo)fallback()}
   img.src=src;logo.replaceChildren(img)
  }
  if(id?.startsWith('data:')){paint(id);return}
  if(local){
   const key=id||localSite(url)?.[2]
   paint(Object.hasOwn(icons,key)?icons[key]:null)
   return
  }
  fallback()
  if(!url)return
  const u=new URL(url)
  if(u.port||!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(u.hostname)||
   /\.(localhost|local|internal|arpa|lan|home|invalid|test|onion)$/i.test(u.hostname))return
  websiteIcon(u.origin).then(data=>{
   if(logo.renderToken===token&&logo.isConnected)paint(data)
  })
 }
 async function smallIcon(src){
  const img=new Image()
  img.src=src;await img.decode()
  if(!img.naturalWidth||!img.naturalHeight)throw Error()
  const canvas=make('canvas');canvas.width=canvas.height=48
  const ratio=48/Math.max(img.naturalWidth,img.naturalHeight)
  const w=img.naturalWidth*ratio,h=img.naturalHeight*ratio
  canvas.getContext('2d').drawImage(img,(48-w)/2,(48-h)/2,w,h)
  return canvas.toDataURL('image/png')
 }
 function trackPending(save){
  const waiting=new Set()
  return (key,active)=>{
   if(active)waiting.add(key);else waiting.delete(key)
   save.disabled=waiting.size>0
  }
 }
 function lookupQueue(){
  const queue=[]
  let running=0
  function run(){
   if(!queue.length||running>=3)return
   running++
   queue.shift()().finally(()=>{running--;run()})
  }
  return task=>{queue.push(task);run()}
 }
 function iconEditor(url,name,icon,pending,enqueue=task=>task(),deferLogo=false){
  const wrap=icon,preview=make('span','logo')
  wrap.append(preview)
  const status=make('small','lookup')
  status.setAttribute('role','status');url.after(status)
  const original={url:url.value,name:name.value,icon:icon.value}
  const update=()=>drawIcon(preview,icon.value,name.value,local?siteUrl(url.value):!deferLogo&&url.value===original.url?original.url:'')
  let touchedName=false,touchedIcon=false,serial=0,timer,controller
  const selectImage=data=>{icon.value=data;update()}
  name.addEventListener('input',()=>{touchedName=true;update()})
  const file=make('input')
  file.type='file';file.hidden=true;file.accept='image/png,image/jpeg,image/webp,image/x-icon'
  wrap.append(file)
  const upload=button('上传图标',()=>file.click(),'link')
  wrap.append(upload)
  file.onchange=async()=>{
   const f=file.files[0];if(!f)return
   pending(file,true)
   touchedIcon=true
   try{
    if(f.size>2000000)throw Error()
    const src=await new Promise((resolve,reject)=>{
     const reader=new FileReader()
     reader.onload=()=>resolve(reader.result)
     reader.onerror=()=>reject(reader.error)
     reader.readAsDataURL(f)
    })
    selectImage(await smallIcon(src));err.textContent=''
   }catch{err.textContent='请选择 2 MB 以内的有效图片。'}
   finally{pending(file,false);file.value=''}
  }
  update()
  url.placeholder='https://example.com'
  url.oninput=()=>{
   clearTimeout(timer);controller?.abort()
   const current=++serial
   status.textContent=''
   pending(url,false)
   if(url.value.trim()===original.url){
    if(!touchedName)name.value=original.name
    if(!touchedIcon)icon.value=original.icon
    update();return
   }
   if(!touchedName)name.value=''
   if(!touchedIcon)icon.value=''
   update()
   let u
   try{
    const raw=url.value.trim()
    u=new URL(raw.includes('://')?raw:'https://'+raw)
    if(u.protocol!=='https:'||!u.hostname.includes('.')||u.username||u.password)return
   }catch{return}
   const fallback=u.hostname.replace(/^www\./i,'').slice(0,60)
   if(local){
    const site=localSite(u)
    if(!touchedName)name.value=site?.[0]||fallback
    if(!touchedIcon)icon.value=site?.[2]||''
    update()
    return
   }
   if(!touchedName)name.value=fallback
   update()
   pending(url,true)
   status.textContent='正在识别…'
   timer=setTimeout(()=>enqueue(async()=>{
    if(current!==serial||!url.isConnected||!dialog.open)return
    controller=new AbortController()
    const active=controller,timeout=setTimeout(()=>active.abort(),7500)
    try{
     const response=await request('/api/metadata',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:u.origin+u.pathname}),signal:controller.signal})
     const v=await response.json()
     if(current!==serial||!url.isConnected)return
     if(v.title&&!touchedName){
      const decoder=make('textarea')
      decoder.innerHTML=v.title.replaceAll('<','&lt;')
      name.value=decoder.value.trim().slice(0,60)||fallback
      update()
     }
     if(v.icon&&!touchedIcon){
      const data=await smallIcon(v.icon)
      if(current===serial&&!touchedIcon)selectImage(data)
     }
    }catch{}finally{
     clearTimeout(timeout)
     if(current===serial){status.textContent='';pending(url,false)}
    }
   }),550)
  }
  return ()=>{
   serial++;clearTimeout(timer);controller?.abort()
   pending(url,false);pending(file,false)
  }
 }
 function siteUrl(value){
  const raw=value.trim()
  try{
   const u=new URL(raw.includes('://')?raw:'https://'+raw)
   if(u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=1024)return u.href
  }catch{}
 }
 function iconField(value=''){
  const field=make('div','icon-picker')
  field.value=value
  return field
 }
 function batchEdit(direct=false,preview=null){
  if(busy||dragCancel)return
  const groups=clone(preview?preview.state.groups:direct?cloud.groups:draft.groups),checks=[]
  panel(preview?'书签导入预览':direct?'批量编辑团队模板':mode==='personal'?'批量编辑个人导航':'批量编辑团队模板')
  dialog.classList.add('batch')
  if(preview)box.append(make('p','import-summary',(preview.merge?'合并':'覆盖')+' · 新增 '+preview.added+' · 跳过 '+preview.skipped+' · 重复 '+preview.duplicates+(local?' · 仅本地保存':' · 团队同步'+(preview.state.follow?'开启':'关闭'))))
  const save=button(preview?'确认保存':direct?'保存模板':'应用修改',apply,'primary')
  const list=make('div','batch-list'),pending=trackPending(save)
  box.append(list)
  function input(parent,title,value,max){
   const el=make('input')
   el.setAttribute('aria-label',title);el.value=value;el.maxLength=max
   el.spellcheck=false;parent.append(el)
   return el
  }
  function invalid(el,message){
   err.textContent=message;el.focus();el.select()
   return false
  }
  const enqueue=lookupQueue(),sections=new Map()
  const removeSelected=button('删除所选',removeChecked,'danger')
  removeSelected.disabled=true
  function checkbox(parent,label){
   const el=make('input')
   el.type='checkbox';el.setAttribute('aria-label',label)
   parent.append(el)
   return el
  }
  function selection(){
   const categories=[],entries=[]
   for(const section of sections.values()){
    if(section.check.checked)categories.push(section)
    for(const entry of section.entries.values())if(entry.check.checked)entries.push(entry)
   }
   return {categories,entries}
  }
  function updateSelection(){
   const {categories,entries}=selection()
   const total=categories.length+entries.length
   removeSelected.disabled=!total
   removeSelected.textContent=total?'删除所选（'+total+'）':'删除所选'
   err.textContent=''
  }
  function removeChecked(){
   const {categories,entries}=selection()
   if(categories.length===groups.length){err.textContent='请至少保留一个分类';return}
   if(!confirm('删除所选的 '+categories.length+' 个分类和 '+entries.length+' 个入口？'))return
   for(const entry of entries)entry.remove()
   for(const section of categories)section.remove()
   for(const section of sections.values())section.syncChildren()
   updateSelection()
  }
  for(const g of groups){
   const head=make('div','batch-head'),rows=make('div'),paste=make('div','batch-paste')
   list.append(head,paste,rows)
   const check=checkbox(head,'选择分类 '+g.name),entries=new Map()
   sections.set(g,{check,entries,syncChildren,remove(){
    pending(text,false)
    head.remove();paste.remove();rows.remove()
    sections.delete(g);groups.splice(groups.indexOf(g),1)
   }})
   check.onchange=()=>{
    for(const entry of entries.values())entry.check.checked=check.checked
    updateSelection()
   }
   function syncChildren(){
    const selected=[...entries.values()].filter(e=>e.check.checked).length
    if(selected!==entries.size)check.checked=false
    check.indeterminate=!check.checked&&selected>0
   }
   const category=input(head,'分类名称',g.name,30),count=make('span')
   const recount=()=>{count.textContent=g.items.length+' 个入口'}
   const toggle=button('＋ 批量新增',()=>{
    if(!paste.hidden&&text.value.trim()){text.focus();return}
    paste.hidden=!paste.hidden
    toggle.setAttribute('aria-expanded',String(!paste.hidden))
    if(!paste.hidden)text.focus()
   },'link')
   toggle.setAttribute('aria-expanded','false')
   head.append(count,toggle)
   recount()
   const text=make('textarea'),hint=make('small')
   text.rows=4;text.spellcheck=false;text.placeholder='每行一个网址，例如\nhttps://example.com\nexample.org'
   text.setAttribute('aria-label','每行一个网址')
   paste.hidden=true
   paste.append(text,button('识别并添加',addLinks,'link'),button('清空',()=>{
    text.value='';text.oninput();text.focus()
   },'link'),hint)
   hint.setAttribute('role','status')
   text.oninput=()=>{
    hint.textContent=text.value.trim()?'点击「识别并添加」后可保存':''
    pending(text,!!text.value.trim())
   }
   function addLinks(){
    const seen=new Set(Array.from(rows.querySelectorAll('input[aria-label="网址"]'),el=>siteUrl(el.value)))
    const additions=[]
    let duplicates=0
    for(const [index,line] of text.value.split(/\r?\n/).entries()){
     const raw=line.trim()
     if(!raw)continue
     const href=siteUrl(raw)
     if(!href||/\s/.test(raw)||!new URL(href).hostname.includes('.')){
      hint.textContent='第 '+(index+1)+' 行网址无效，请填写 HTTPS 网址'
      text.focus();return
     }
     if(seen.has(href)){duplicates++;continue}
     seen.add(href);additions.push(href)
    }
    const limit=preview||mode==='personal'?2048:100
    if(additions.length+g.items.length>limit){
     hint.textContent='此分类还可添加 '+(limit-g.items.length)+' 个入口'
     return
    }
    if(!additions.length&&!duplicates){hint.textContent='请粘贴网址';return}
    text.value='';pending(text,false)
    const first=g.items.length
    for(const href of additions){
     const item=['','','',M.uid()]
     g.items.push(item)
     addRow(item,href)
    }
    recount()
    const result='新增 '+additions.length+' 个'+(duplicates?'，跳过 '+duplicates+' 个重复网址':'')
    hint.textContent=additions.length?'':result
    if(additions.length){
     syncChildren();updateSelection()
     toggle.click()
     const summary=make('small','batch-result',result)
     summary.setAttribute('role','status')
     rows.children[first].prepend(summary)
     rows.children[first].scrollIntoView({block:'center'})
    }
   }
   checks.push(()=> !head.isConnected||(g.name=category.value.trim())||invalid(category,'请填写分类名称'))
   for(const item of g.items)addRow(item)
   function addRow(item,href){
    const row=make('div','batch-row'),address=make('div'),icon=iconField(item[2])
    rows.append(row)
    const pick=checkbox(row,'选择入口 '+(item[0]||href))
    pick.onchange=()=>{syncChildren();updateSelection()}
    const name=input(row,'名称',item[0],60)
    row.append(address,icon)
    const url=input(address,'网址',item[1],1024)
    const dispose=iconEditor(url,name,icon,pending,enqueue,!!preview)
    function remove(){
     dispose();row.remove();entries.delete(item)
     g.items.splice(g.items.indexOf(item),1);recount()
    }
    entries.set(item,{check:pick,remove})
    if(href){
     row.classList.add('added')
     row.append(button('移除',()=>{
      remove();syncChildren();updateSelection()
     },'link'))
     url.value=href;url.dispatchEvent(new Event('input'))
    }
    checks.push(()=>{
     if(!row.isConnected)return true
     if(!name.value.trim())return invalid(name,'请填写入口名称')
     const href=url.value===item[1]?item[1]:siteUrl(url.value)
     if(!href)return invalid(url,'请填写有效的 HTTPS 网址，不含账号或密码')
     item[0]=name.value.trim();item[1]=href;item[2]=icon.value
     return true
    })
   }
  }
  actions(save,button('取消',preview?settings:direct?adminPanel:close,'secondary'),removeSelected)
  box.lastElementChild.append(make('small','',preview?'保存前自动备份当前配置。':direct?'保存后需发布才会同步给现有用户。':mode==='personal'?'应用后点「完成」保存到当前 Profile。':'应用后点「保存模板」。'))
  function apply(){
   if(save.disabled||!checks.every(check=>check()))return
   if(preview){
    try{savePreview(preview,groups)}catch(e){err.textContent=e.message}
    return
   }
   if(!M.valid(groups,mode==='personal')){err.textContent='请检查分类、入口和图标格式';return}
   if(direct)begin('admin')
   if(mode==='personal')draft.conflicts=draft.conflicts.filter(id=>{
    const entry=M.item(groups,id)
    return entry&&entry[1]!==M.item(draft.base,id)?.[1]
   })
   draft.groups=groups
   if(direct)commit()
   else{close();render()}
  }
 }
 function edit(i,j){
  if(busy||dragCancel)return
  const gs=draft.groups,g=gs[i],cat=j===undefined,isNew=cat?i===-1:j===-1,v=cat?null:g.items[j]
  const base=mode==='personal'&&!isNew?(cat?M.group(draft.base,g.id):M.item(draft.base,v[3])):null
  panel((isNew?'新增':'编辑')+(cat?'分类':'入口'))
  const name=field('名称',cat?g?.name:v?.[0]);name.maxLength=cat?30:60
  let url,icon,group
  if(!cat){
   url=field('网站地址（HTTPS）',v?.[1],'url')
   box.prepend(url.parentElement)
   if(base&&draft.conflicts.includes(v[3])){
    const hint=make('p','hint','默认网址已更新 · '+base[1]+' ')
    hint.append(button('使用默认网址',()=>{if(confirm('恢复默认网址并重新识别名称和图标？')){url.value=base[1];url.dispatchEvent(new Event('input'))}},'link'));box.append(hint)
   }
   function select(title,values,id){
    const l=make('label','',title),s=make('select')
    for(const [k,n] of values)s.add(new Option(n,k))
    s.value=id;l.append(s);box.append(l);return s
   }
   group=select('分类',gs.map((g,k)=>[k,g.name]),i)
   icon=iconField(v?.[2])
   box.append(icon)
  }
  function done(){close();render()}
  function apply(){
   const n=name.value.trim()
   if(!n){err.textContent='请填写名称';return}
   if(cat){
    if(isNew)gs.push({id:M.uid(),name:n,items:[]})
    else g.name=n
   }else{
    const href=siteUrl(url.value)
    if(!href){err.textContent='请填写有效的 HTTPS 网址，不含账号或密码';return}
    const entry=[n,href,icon.value,v?.[3]||M.uid()]
    if(!isNew&&+group.value===i)g.items[j]=entry
    else{if(!isNew)g.items.splice(j,1);gs[group.value].items.push(entry)}
    if(base&&base[1]===href)draft.conflicts=draft.conflicts.filter(k=>k!==v[3])
   }
   done()
  }
  const btns=[button('确定',apply,'primary'),button('取消',close,'secondary')]
  if(base)btns.push(button(cat?'恢复分类':'恢复入口',()=>{
   if(!confirm(cat?'恢复该分类的默认名称和内容？分类内个人新增的入口将移除。':'恢复该入口的默认名称、网址、图标和位置？'))return
   if(cat)M.resetGroup(draft,g.id);else M.resetItem(draft,v[3])
   done()
  },'secondary'))
  if(!isNew)btns.push(button('删除',()=>{
   if(cat&&gs.length===1){err.textContent='请至少保留一个分类';return}
   if(!confirm(cat?'删除「'+g.name+'」和其中的 '+g.items.length+' 个入口？':'删除「'+v[0]+'」？'))return
   if(cat)gs.splice(i,1);else g.items.splice(j,1)
   done()
  },'danger'))
  actions(...btns)
  if(!cat)iconEditor(url,name,icon,trackPending(btns[0]))
  ;(isNew&&!cat?url:name).focus()
 }
 async function accountRequest(action,details){
  const r=await request('/api/account/'+action,{credentials:'same-origin',cache:'no-store',...details?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(details)}:{}})
  const v=await r.json()
  if(!r.ok)throw Error(v.error||'操作失败，请稍后再试。')
  signedIn=!!v.active
  return v
 }
 async function openAdmin(){
  try{
   const v=await api('POST',{})
   if(!dialog.open)return
   signedIn=true;sync(v);render();adminPanel()
  }catch(e){if(dialog.open){if(!signedIn)login();else err.textContent=e.message}}
 }
 function login(nextAction=openAdmin,type='login'){
  const reset=type==='recover',change=type==='change'
  panel(reset?'找回密码':change?'修改密码':'管理员登录',true)
  const form=make('form')
  form.method='post';form.action='./';form.autocomplete='on'
  box.append(form)
  function entry(label,name,auto,kind='password'){
   const l=make('label','',label),input=make('input')
   input.name=name;input.id='admin-'+name;input.type=kind;input.autocomplete=auto
   input.required=true;input.maxLength=128;input.spellcheck=false
   input.setAttribute('autocapitalize','none')
   l.htmlFor=input.id;l.append(input);form.append(l);return input
  }
  const user=entry('管理员账号','username','username','text')
  if(change||reset){user.value='lexiezou';user.readOnly=true}
  const secret=reset?entry('一次性恢复码','recovery','off','text'):entry(change?'当前密码':'密码','password','current-password')
  let updated,repeat
  if(change||reset){
   updated=entry('新密码（至少 14 位）','new-password','new-password')
   updated.minLength=14
   repeat=entry('确认新密码','confirm-password','new-password')
  }
  form.append(make('p','footnote',reset||change?'其他设备将退出，旧恢复码将失效。':'30 天免登录，请使用个人设备。'))
  const row=make('div','actions'),submit=make('button','primary',change||reset?'保存新密码':'登录')
  submit.type='submit';row.append(submit);form.append(row)
  if(!change&&!reset){
   const forgot=button('忘记密码',()=>login(nextAction,'recover'),'link')
   forgot.type='button';row.append(forgot)
  }
  form.onsubmit=async e=>{
   e.preventDefault()
   if(submit.disabled)return
   if(updated&&updated.value!==repeat.value){err.textContent='两次输入的新密码不一致';return}
   submit.disabled=true;err.textContent=''
   const lock=e=>e.preventDefault()
   dialog.addEventListener('cancel',lock);$('#close').disabled=true
   try{
    const v=await accountRequest(type,{username:user.value.trim(),[reset?'recovery':'password']:secret.value,next:updated?.value})
    if(v.recovery){
     panel('保存新恢复码',true)
     box.append(make('p','','仅显示一次，请更新 LastPass 安全笔记。'))
     const code=field('一次性恢复码',v.recovery)
     code.readOnly=true;code.autocomplete='off';code.onclick=()=>code.select()
     actions(button('已保存，继续',nextAction,'primary'))
    }else await nextAction()
   }catch(e){err.textContent=e.message}
   finally{submit.disabled=false;dialog.removeEventListener('cancel',lock);$('#close').disabled=false}
  }
  ;(change||reset?secret:user).focus()
 }
 async function logout(){
  try{await accountRequest('logout',{});settings();notice('已退出管理员账号')}
  catch(e){err.textContent=e.message}
 }
 function optionIcons(symbols){
  box.querySelectorAll('.option').forEach((b,i)=>{
   b.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="'+symbols[i]+'"/></svg>')
  })
 }
 function adminPanel(){
  panel('团队模板',true)
  $('h3').append(make('small','','已发布 v'+cloud.version))
  const changed=JSON.stringify(cloud.groups)!==JSON.stringify(cloud.published)
  option('编辑默认模板',()=>begin('admin'),cloud.groups.length+' 个分类')
  option('批量编辑',()=>batchEdit(true),M.all(cloud.groups).length+' 个入口')
  option('发布新版本',async()=>{
   if(!confirm('发布 v'+(cloud.version+1)+'？所有用户将同步更新，个人修改会保留。'))return
   publish.disabled=true;busy=true;box.inert=true
   try{sync(await api('PUT',{action:'publish',rev:cloud.rev}));render();adminPanel();notice('新版本已发布')}
   catch(e){err.textContent=e.message;publish.disabled=false}
   finally{busy=false;box.inert=false}
  },changed?'待发布 v'+(cloud.version+1):'无新修改')
  const publish=box.lastElementChild
  publish.setAttribute('aria-label','发布新版本')
  publish.disabled=!changed
  publish.classList.toggle('pending',changed)
  box.append(make('div','divider'))
  option('修改密码',()=>login(openAdmin,'change'))
  option('退出登录',logout)
  optionIcons([
   'M13 6H5v14h14v-8M10 14l1-4 8-8 3 3-8 8-4 1ZM17 4l3 3',
   'M3 4h18v16H3zM3 10h18M3 15h18M10 4v16',
   'M4 14v5h16v-5M12 15V3m-5 5 5-5 5 5',
   'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 15v2',
   'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5'
  ])
  box.append(make('p','footnote','保存仅影响新用户，发布后同步给所有人。'))
 }
 const backupKey='launchpad.beforeBookmarks.v1'
 function ensureCurrent(snapshot){
  if(stale||read(storageKey)!==snapshot)throw Error('配置已变更，请重新打开导航设置。')
 }
 function savePreview(preview,groups){
  ensureCurrent(preview.snapshot)
  const state={...preview.state,groups}
  state.conflicts=state.conflicts.filter(id=>M.item(groups,id))
  if(!M.check(state))throw Error('请检查书签分类和网址。')
  const priorBackup=read(backupKey)
  try{
   localStorage.setItem(backupKey,preview.snapshot)
   persist(state)
  }catch{
   if(priorBackup==null)localStorage.removeItem(backupKey)
   else localStorage.setItem(backupKey,priorBackup)
   throw Error('本地空间不足或不可用，未导入。请减少书签数量。')
  }
  selected='all';keep('launchpad.active',selected)
  if(preview.team){cloud=preview.team;keep(cacheKey,JSON.stringify(cloud))}
  close();render();notice('导入成功，已备份原配置')
 }
 function importBookmarks(){
  const id=local?chrome.runtime.id:document.documentElement.dataset.launchpadPicker
  if(!/^[a-p]{32}$/.test(id||'')){
   panel('需要新版 Edge 插件')
   box.append(make('p','','请安装或更新 Launchpad 插件，重新加载后打开新标签页。'))
   actions(button('查看使用说明',()=>{close();$('#help').click()},'primary'),button('返回',settings,'secondary'))
   return
  }
  const snapshot=read(storageKey)
  if(!snapshot||stale||!M.check(parse(storageKey))){err.textContent='请刷新页面后重试';return}
  const hash='#'+crypto.randomUUID(),origin='chrome-extension://'+id
  const picker=window.open(origin+'/picker.html'+hash,'_blank','popup,width=660,height=780')
  if(!picker){err.textContent='请允许弹出窗口后重试';return}
  panel('导入书签')
  const status=make('p','','请在插件窗口选择书签。')
  box.append(status)
  let port
  function stop(){
   window.removeEventListener('message',connect)
   dialog.removeEventListener('close',cancelPicker)
   clearInterval(timer)
   port?.close()
  }
  const timer=setInterval(()=>{
   if(!status.isConnected||picker.closed){
    stop()
    if(dialog.open&&status.isConnected)settings()
   }
  },600)
  function connect(e){
   if(e.source!==picker||e.origin!==origin||e.data!==hash||!status.isConnected)return
   window.removeEventListener('message',connect)
   const pair=new MessageChannel()
   port=pair.port1
   port.onmessage=async event=>{
    port.postMessage('received')
    picker.close()
    stop()
    if(!dialog.open||!status.isConnected)return
    try{
     ensureCurrent(snapshot)
     const preview=importLinks(M,personal,event.data)
     preview.snapshot=snapshot
     if(!local&&preview.state.follow){
      status.textContent='正在核对团队版本…'
      const team=await api()
      if(!dialog.open||!status.isConnected)return
      ensureCurrent(snapshot)
      preview.state=resume(preview.state,team)
      preview.team=team
     }
     batchEdit(false,preview)
    }catch(e){
     if(!status.isConnected)return
     settings()
     err.textContent=e.message
    }
   }
   picker.postMessage(hash,origin,[pair.port2])
  }
  window.addEventListener('message',connect)
  function cancelPicker(){stop();picker.close()}
  dialog.addEventListener('close',cancelPicker,{once:true})
  actions(button('返回',()=>{cancelPicker();settings()},'secondary'))
 }
 async function toggleFollow(e){
  const control=e.currentTarget,snapshot=read(storageKey),enable=personal.follow===false
  control.disabled=true
  control.setAttribute('aria-busy','true')
  err.textContent=''
  try{
   const team=enable?await api():null
   if(!dialog.open||!control.isConnected)return
   ensureCurrent(snapshot)
   persist(enable?resume(personal,team):{...personal,follow:false})
   if(team){cloud=team;keep(cacheKey,JSON.stringify(team))}
   control.setAttribute('aria-checked',String(enable))
   $('h3 small').textContent='团队 v'+personal.version
  }catch{if(control.isConnected)err.textContent='无法切换同步，请刷新并联网重试。'}
  finally{
   control.disabled=false
   control.removeAttribute('aria-busy')
   if(control.isConnected&&dialog.open&&document.activeElement===document.body)control.focus({preventScroll:true})
  }
 }
 function restoreBackup(){
  try{
   const backup=parse(backupKey)
   if(!M.check(backup)||stale)throw Error('备份不可用或配置已变更，请刷新后重试。')
   if(!confirm('恢复最近一次书签导入前的配置？当前个人修改将被替换。'))return
   persist(backup);selected='all';keep('launchpad.active',selected)
   close();render();notice('已恢复导入前的配置')
  }catch(e){err.textContent=e.message}
 }
 async function manualSync(e){
  const control=e.currentTarget,snapshot=read(storageKey)
  control.disabled=true
  control.querySelector('small').textContent='同步中…'
  err.textContent=''
  try{
   const team=await pullTemplate(endpoint)
   if(!dialog.open||!control.isConnected)return
   ensureCurrent(snapshot)
   const next=mergePublished(M,personal,team)
   if(next!==personal)persist(next)
   render();settings()
   $('h3 small').textContent='已同步 · v'+next.version
  }catch(e){
   if(!control.isConnected)return
   control.disabled=false
   control.querySelector('small').textContent='重试'
   err.textContent=e instanceof TypeError||e.name==='TimeoutError'?'同步失败，本地配置未变更，请检查网络。':e.message
  }
 }
 function settings(){
  panel('导航设置')
  if(!personal){box.append(make('p','','请联网加载团队模板。'));return}
  dialog.classList.add('settings')
  $('h3').append(make('small','','团队 v'+personal.version))
  const divide=()=>box.append(make('div','divider'))
  option('导入书签',importBookmarks,'Edge')
  const hasBackup=!!read(backupKey)
  if(hasBackup)option('恢复导入前配置',restoreBackup,'最近一次')
  if(local){
   option('手动同步团队模板',manualSync,'仅下载')
   option('Google 搜索框',()=>{
    keep(searchKey,$('#search').hidden?'0':'1')
    showSearch();settings()
   })
  }else option('团队模板同步',toggleFollow)
  const toggle=box.lastElementChild
  toggle.setAttribute('role','switch')
  toggle.setAttribute('aria-checked',String(local?!$('#search').hidden:personal.follow!==false))
  toggle.title=local?'提交搜索时才会访问 Google':'重新开启后仅接收未来的团队更新'
  toggle.querySelector('small').replaceWith(make('i','switch-track'))
  divide()
  option('导出配置',()=>{
   const a=make('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(personal,null,2)],{type:'application/json'}))
   a.download='Launchpad-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
  },'JSON')
  const input=make('input');input.type='file';input.accept='.json,application/json';input.hidden=true;box.append(input)
  option('导入配置',()=>input.click(),'JSON')
  input.onchange=async()=>{
   const f=input.files[0];if(!f)return
   try{
    if(f.size>5000000)throw Error('备份文件过大')
    const p=JSON.parse(await f.text())
    if(stale)throw Error('其他标签页已更新，请关闭设置后重试。')
    if(!M.check(p)||(!local&&p.version>cloud.version))throw Error('无效的备份或备份版本过新，请先联网同步')
    if(!confirm('仅导入可信的备份。导入后将替换当前个人配置，是否继续？'))return
    persist(local?p:syncPersonal(M,p,cloud.published,cloud.version));render();settings()
   }catch(e){err.textContent=e instanceof SyntaxError?'无法读取 JSON 文件':e.message}
   finally{input.value=''}
  }
  divide()
  option('找回已删除项',removed)
  option('恢复默认设置',async()=>{
   try{
    if(local){
     if(!confirm('清除个人修改，恢复本地保存的模板 v'+personal.version+'？'))return
     persist(M.fresh(personal.base,personal.version))
     selected='all';keep('launchpad.active',selected);render();close()
     return
    }
    const v=await api()
    if(!confirm('将清除所有个人修改，使用最新团队默认模板。是否继续？'))return
    persist(M.fresh(v.groups,v.version));sync(v);selected='all';keep('launchpad.active',selected);render();close()
   }catch(e){err.textContent=e.message}
  })
  divide()
  if(local)option('管理员登录',()=>window.open('https://am-team-2026.github.io/launchpad/','_blank','noopener,noreferrer'),'前往网页版')
  else option('管理员登录',openAdmin)
  const admin=box.lastElementChild
  const symbols=[
   'M6 3h12v18l-6-4-6 4z',
   ...(hasBackup?['M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2']:[]),
   'M4 8a9 9 0 0 1 15-2l2 2m0-5v5h-5M20 16a9 9 0 0 1-15 2l-2-2m0 5v-5h5',
   ...(local?['M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M16 15l6 6']:[]),
   'M4 14v5h16v-5M12 3v12m-5-5 5 5 5-5',
   'M4 14v5h16v-5M12 15V3m-5 5 5-5 5 5',
   'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2',
   'M4 7h16M4 17h16M9 4v6M15 14v6',
   'M12 2 4 5v6q0 7 8 11 8-4 8-11V5Z M9 12l2 2 4-5'
  ]
  optionIcons(symbols)
  box.append(make('p','footnote','配置仅存本地，清除数据前请先导出。'))
  if(local)return
  accountRequest('status').then(v=>{if(admin.isConnected&&v.active)admin.querySelector('span').textContent='管理团队模板'}).catch(()=>{})
 }
 function removed(){
  panel('恢复已删除的内容')
  const snapshot=read(storageKey),p=clone(personal)
  let count=0
  function offer(name,id,cat){
   count++
   option(name,()=>{
    if(!confirm('恢复「'+name+'」？'))return
    try{
     if(stale||snapshot!==read(storageKey))throw Error('其他标签页已更新，请关闭设置后重试。')
    if(cat)M.resetGroup(p,id);else M.resetItem(p,id)
     persist(p);render();removed()
    }catch(e){err.textContent=e.message}
   },cat?'恢复分类':'恢复入口')
  }
  for(const g of p.base){
   if(!M.group(p.groups,g.id))offer(g.name,g.id,true)
   for(const a of g.items)if(!M.item(p.groups,a[3]))offer(a[0],a[3],false)
  }
  if(!count)box.append(make('p','','没有可恢复的默认入口或分类。'))
  actions(button('返回设置',settings,'secondary'))
 }
 $('#manage').onclick=settings
 render();refresh()
 if(!local&&'serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})
}
client()
