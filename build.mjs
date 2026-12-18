import {mkdir,copyFile,readFile,writeFile,mkdtemp} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
const root='dist'
await mkdir(root,{recursive:true})
const files=['index.html','app.js','bookmarks.js','manual.js','edge-guide.png','defaults.js','model.js']
const hash=createHash('sha256')
for(const f of files){
 const from=(['defaults.js','model.js'].includes(f)?'supabase/functions/launchpad/':'web/')+f
 let content=await readFile(from)
 if(f==='index.html'){
  // Website-only downloads must stay out of the offline extension.
  const downloads=await readFile('web/downloads.html','utf8')
  const styles=await readFile('web/downloads.css','utf8')
  content=content.toString()
   .replace('</style>',styles+'</style>')
   .replace('<p>每个 Profile 安装一次，共用同一文件夹。</p>',downloads)
   .replace('<a href="./launchpad-edge.zip" download>下载 Edge 插件</a>','解压所选版本。')
   .replace('<strong>更新</strong>','<strong>标准版更新</strong>')
 }
 hash.update(content)
 await writeFile(join(root,f),content)
}
const tmp=await mkdtemp(join(tmpdir(),'launchpad-zip-'))
await mkdir(join(tmp,'launchpad-edge'))
for(const f of ['manifest.json','newtab.html','newtab.js','bridge.js','picker.html','picker.js','picker.css'])await copyFile('extension/'+f,join(tmp,'launchpad-edge',f))
execFileSync('zip',['-q','-r','extension.zip','launchpad-edge'],{cwd:tmp})
await copyFile(join(tmp,'extension.zip'),join(root,'launchpad-edge.zip'))
const script=await readFile('web/sw.js','utf8')
await writeFile('dist/sw.js',script.replace('BUILD_HASH',hash.update(script).digest('hex').slice(0,16)))
await writeFile('dist/.nojekyll','')
await import('./privacy/build.mjs')
