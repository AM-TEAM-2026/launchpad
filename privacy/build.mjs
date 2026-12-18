import {mkdir,copyFile,readFile,writeFile,mkdtemp} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const tmp=await mkdtemp(join(tmpdir(),'launchpad-local-'))
const name='Launchpad-Privacy',root=join(tmp,name)
await mkdir(root)
for(const file of ['web/app.js','web/manual.js','web/bookmarks.js','web/edge-guide.png',
 'supabase/functions/launchpad/model.js','supabase/functions/launchpad/defaults.js',
 'extension/picker.css','extension/picker.js','privacy/manifest.json']){
 await copyFile(file,join(root,file.split('/').at(-1)))
}
const picker=(await readFile('extension/picker.html','utf8'))
 .replace('<html lang="zh-CN">','<html lang="zh-CN" data-local>')
 .replace(/<label class="sync-option">.*<\/label>/,'<input type="hidden" id="follow">')
 .replace('仅将勾选项传给 Launchpad。保存后按域名获取网站图标。','仅在本地处理勾选项，不会访问书签网址。')
await writeFile(join(root,'picker.html'),picker)
const html=await readFile('web/index.html','utf8')
const theme=html.match(/<script>(.*?)<\/script>/)[1]
await writeFile(join(root,'theme.js'),theme)
const page=html.replace('<html lang="zh-CN">','<html lang="zh-CN" data-local>')
 .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,'<meta http-equiv="x-dns-prefetch-control" content="off">')
 .replace(/<script>.*?<\/script>/,'<script src="./theme.js"></script>')
 .replace(/<a href="\.\/launchpad-edge.zip".*?<\/a>/,'解压隐私增强版压缩包。')
 .replace(/<p><strong>更新<\/strong>.*?<\/p>/,
 '<p><strong>迁移</strong>旧版请先导出个人 JSON，再在本页导入。移除扩展前请备份。</p>'+
 '<p><strong>隐私</strong>图标和名称在本地匹配，可手动修改。搜索提交后才发送给 Google。打开链接或管理网页版时会访问相应网站。</p>'+
 '<p><strong>更新</strong>导航设置 → 手动同步团队模板。首次需授权连接团队服务，仅下载已发布版本用于合并，保留个人修改。网址冲突在编辑时提示。</p>')
if(!page.includes('data-local')||page.includes('<script>')||page.includes('.zip'))throw Error('Check local page markup')
await writeFile(join(root,'index.html'),page)
await mkdir('dist',{recursive:true})
execFileSync('zip',['-q','-r','extension.zip',name],{cwd:tmp})
await copyFile(join(tmp,'extension.zip'),'dist/Launchpad-Privacy.zip')
