# Launchpad

[工作导航](https://am-team-2026.github.io/launchpad/) 为团队提供共享模板，每个浏览器 Profile 保存独立的个人配置。

## 发布

- 前端在 web/，浏览器插件在 extension/。Node 24 和 zip 可执行文件即可构建。运行 `node build.mjs && node --test test.mjs`。仅 dist/ 是 Pages 制品。
- main 的 GitHub Actions 工作流仅构建、测试并部署 GitHub Pages。使用 GitHub 内置 Pages 权限，无需 Supabase 管理密钥。
- Supabase 官方集成从根目录应用 supabase/migrations 和 supabase/functions/launchpad。修改数据库请追加迁移，不要改已执行的 SQL。不要在公开仓库添加实际用户配置、密钥或登录资料。
- API 使用自有管理员会话，Supabase 平台 JWT 校验关闭。数据表启用 RLS 并撤销匿名及 authenticated 直接访问。只在函数中使用服务端密钥。保留现有数据库，初始化接口不能覆盖已有管理员。新部署环境需要重新配置初始化摘要。
- 生产网址变更时同时更新 API 的允许来源、页面连接策略、服务工作线程范围和插件目标。Pages 项目共享同一站点来源，只有可信人员可在该账号下发布页面。

## 使用

首次在目标 Profile 打开网站，按「使用说明」配置。迁移前在旧站「导航设置」中导出个人 JSON，再到新站导入。请勿分享个人备份。账号密码可在新网址保存到 LastPass。会话仅在当前浏览器保存，30 天后过期。

## Edge 书签导入（插件 1.2.1）

- 解压新版 ZIP，替换原目录内的文件，在每个需要升级的 Profile 中重新加载插件并打开新标签页。旧版新标签页跳转仍可用。
- 在「导航设置 → 导入书签」中按需授权。插件只用 getTree 读取书签，选择在插件窗口完成。仅勾选的内容经一次性 MessageChannel 交给导航页，不会回写收藏夹。服务端获取网站图标时会收到域名。
- 确认保存后，当前 Profile 的原配置保存在 launchpad.beforeBookmarks.v1，每次成功导入替换上次备份。清除网站数据会同时清除本地配置和备份。
- 默认关闭团队同步。重新开启时以最新已发布版本为基准，保留个人导航，后续只接收新的版本变化。未导入且未更改同步开关的配置沿用原合并规则。
