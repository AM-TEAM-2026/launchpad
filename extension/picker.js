const local=document.documentElement.hasAttribute('data-local')
const site=local?location.origin:'https://am-team-2026.github.io'
const $=id=>document.getElementById(id)
const entries=[],folders=[]
let channel
// A transferred port stays bound to the initiating page even if its tab navigates.
// Edge may initially open a new-tab popup without extension APIs.
if(local&&!chrome.permissions){
 if(!location.search)location.replace('picker.html?retry'+location.hash)
 else $('error').textContent='扩展权限不可用，请重新加载插件后再试。'
}else if(window===top && opener && location.hash){
 window.addEventListener('message',e=>{
  if(channel||e.origin!==site||e.source!==opener||e.data!==location.hash||!e.ports[0])return
  channel=e.ports[0]
  channel.onmessage=event=>{if(event.data==='received')window.close()}
  $('read').disabled=false
  chrome.permissions.contains({permissions:['bookmarks']}).then(granted=>{
   if(granted&&!$('read').disabled)load(false)
  })
 })
 opener.postMessage(location.hash,site)
}else $('error').textContent='请从 Launchpad 的导航设置打开。'

function update(){
 const sums=[0]
 for(const {box} of entries)sums.push(sums.at(-1)+Number(box.checked))
 for(const {box,start,end} of folders){
  const n=sums[end]-sums[start]
  box.checked=n>0&&n===end-start
  box.indeterminate=n>0&&n<end-start
 }
 $('count').textContent='已选 '+sums.at(-1)+' / '+entries.length
 $('preview').disabled=!sums.at(-1)
}
function folder(box,start,end){
 folders.push({box,start,end})
 box.disabled=end===start
 box.onchange=()=>{
  for(let i=start;i<end;i++)entries[i].box.checked=box.checked
  update()
 }
}
function walk(parent,node,path,root=false){
 const label=document.createElement('label'),box=document.createElement('input')
 box.type='checkbox'
 label.append(box,node.title||node.url||'未命名')
 if(node.url){
  label.title=node.url
  parent.append(label)
  entries.push({box,link:{name:node.title,url:node.url,path,folder:node.parentId}})
  box.onchange=update
  return
 }
 const details=document.createElement('details'),summary=document.createElement('summary'),children=document.createElement('div')
 details.open=root
 summary.append(label);details.append(summary,children);parent.append(details)
 const start=entries.length
 const next=root?[]:[...path,node.title||'未命名']
 for(const child of node.children||[])walk(children,child,next)
 folder(box,start,entries.length)
}
async function load(ask){
 $('read').disabled=true
 $('error').textContent=''
 try{
  if(ask&&!await chrome.permissions.request({permissions:['bookmarks']})){
   $('error').textContent='未授权，未导入任何书签。'
   return
  }
  const [root]=await chrome.bookmarks.getTree()
  $('tree').replaceChildren()
  entries.length=folders.length=0
  for(const node of root.children)walk($('tree'),node,[],true)
  folder($('all'),0,entries.length)
  update()
  $('follow').checked=false
  $('intro').hidden=true
  $('pick').hidden=false
 }catch{
  $('error').textContent='读取失败，请检查插件权限后重试。'
 }finally{$('read').disabled=false}
}
$('read').onclick=()=>load(true)
$('cancel').onclick=()=>window.close()
$('preview').onclick=()=>{
 if(opener.closed){$('error').textContent='原导航页已关闭，请重新导入。';return}
 const links=entries.filter(e=>e.box.checked).map(e=>e.link)
 if(!links.length)return
 channel.postMessage({links,merge:$('merge').checked,follow:$('follow').checked})
 $('preview').disabled=true
 setTimeout(()=>{$('error').textContent='请返回导航页查看，若页面已刷新请重新导入。'},2500)
}
