import {mkdir,copyFile,readFile,writeFile,mkdtemp} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
const root='dist'
await mkdir(root,{recursive:true})
const files=['index.html','app.js','bookmarks.js','edge-guide.png','defaults.js','model.js']
const hash=createHash('sha256')
for(const f of files){
 const from=(['defaults.js','model.js'].includes(f)?'supabase/functions/launchpad/':'web/')+f
 hash.update(await readFile(from))
 await copyFile(from,join(root,f))
}
const tmp=await mkdtemp(join(tmpdir(),'launchpad-zip-'))
await mkdir(join(tmp,'launchpad-edge'))
for(const f of ['manifest.json','newtab.html','newtab.js','bridge.js','picker.html','picker.js','picker.css'])await copyFile('extension/'+f,join(tmp,'launchpad-edge',f))
execFileSync('zip',['-q','-r','extension.zip','launchpad-edge'],{cwd:tmp})
await copyFile(join(tmp,'extension.zip'),join(root,'launchpad-edge.zip'))
const script=await readFile('web/sw.js','utf8')
await writeFile('dist/sw.js',script.replace('BUILD_HASH',hash.update(script).digest('hex').slice(0,16)))
await writeFile('dist/.nojekyll','')
