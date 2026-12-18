import {syncPersonal} from './bookmarks.js'

// A manual pull only consumes published data. Ignore admin drafts and never
// send a profile, session, bookmark, or local version to the server.
export async function pullTemplate(endpoint){
 const origins=[new URL(endpoint).origin+'/*']
 if(!await chrome.permissions.request({origins}))throw Error('未授权连接团队服务，本地配置未变更。')
 const response=await fetch(endpoint+'/api/v2',{
  credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
  cache:'no-store',signal:AbortSignal.timeout(12000)
 })
 if(!response.ok)throw Error('团队服务暂不可用，请稍后再试。')
 return response.json()
}

export function mergePublished(M,p,{published,version}){
 if(!Number.isSafeInteger(version)||version<1||!M.valid(published))throw Error('团队模板格式无效。')
 if(version<p.version)throw Error('本地版本较新，已保留当前配置。')
 if(version===p.version){
  if(JSON.stringify(p.base)===JSON.stringify(published))return p
  // A locally bundled starter and the first published template may both be v1.
  p={...p,version:version-1}
 }
 return syncPersonal(M,{...p,follow:true},published,version)
}
