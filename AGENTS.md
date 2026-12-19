# AGENTS.md

## 这是什么

「坐香历」——本地桌面番茄钟（包名 `focusflow`，打包产物 `FocusFlow`），中文界面。视觉世界是「历骨山境」：骨架沿用历书（刊头两种历、页脚朱批「正」字记功、坐/炷/燃的文案口径），中间是一整幅随相位流转的空山——起课前空山、起课落雨、暂停雨住、功成雨霁月出；这场雨也听得见，雨声与磬全由 WebAudio 合成。控件全部退为笔迹、圈点与细线，朱红只作印与朱批。无账号、无网络、无遥测。

## 跑起来

```bash
npm run tauri dev          # 真实桌面窗口（需 Rust + MSVC Build Tools + Windows SDK）
npm run dev                # 仅前端预览 http://localhost:1420，数据库/窗口/通知/托盘全部静默降级
npm run build              # tsc + vite，前端验证
npm test                   # vitest，只测计时纯逻辑
npm run tauri build -- --bundles nsis  # 打安装包，产物在 src-tauri/target/release/bundle/nsis/
cd src-tauri && cargo check  # Rust 侧验证
```

跑真实窗口需要 MSVC Build Tools 与 Windows SDK；缺了它们，`npm run tauri dev` 与 `cargo check` **都会**失败——连依赖的构建脚本、过程宏都链不了（Rust 退而调用 Git 自带的 `link.exe`）。开发机已于 2026-12-18 用 winget 装好（`Microsoft.VisualStudio.2022.BuildTools` + `Microsoft.VisualStudio.Workload.VCTools --includeRecommended`）。

`npm run tauri dev` 会执行 `beforeDevCommand`（即 `npm run dev`）。**若已有 `npm run dev` 在跑**，第二个会因 1420 端口被占而退出，连带 `tauri dev` 失败——先停掉预览服务器，或改成复用它：`node node_modules/@tauri-apps/cli/tauri.js dev --config '{"build":{"beforeDevCommand":null}}'`（`--no-dev-server` 关的是 Tauri 内置静态服务器，不管这个）。

安装包命令行：`FocusFlow_<版本>_x64-setup.exe /S` 静默安装（当前用户、不提权，会建开始菜单与桌面快捷方式，不自动启动）；`/NS` 是**不建快捷方式**而不是不启动，`/R` 才是装完启动。

已安装的正式版是单实例：跑开发版之前先从托盘退出它，否则开发版一启动就只是把正式版的窗口唤到前面。开发版与正式版共用同一个标识（`com.focusflow.desktop`），所以**数据也共用**——`app.db`、`settings.json`、WebView2 里的 `localStorage` 都是同一份，开发版里改了什么正式版都看得见。开机自启默认开，开发版一跑就会把 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\FocusFlow` 指向调试版；验完在托盘里取消勾选（或删掉该值），否则登录时会拉起一个没有前端的调试版。从会话的 shell 里直接启动的正式版，可能随会话重启被连带收掉——要留给日常使用，从开始菜单启动，或用 WMI / 任务计划这类脱离会话的方式拉起。

## 技术栈

React 19 + TypeScript + Vite + Tailwind 4。数据走 Local SQLite（`tauri-plugin-sql`），通知用 `tauri-plugin-notification`，全局快捷键用 `tauri-plugin-global-shortcut`，开机自启用 `tauri-plugin-autostart`；托盘、关闭即隐藏、小窗切换、SQL 迁移、开机自启偏好都在 `src-tauri/src/lib.rs`。不引入组件库：控件一律手写，朱不铺底、不加边框按钮。

## 目录与约定

- `src/features/{timer,tasks,stats}/` —— 一功能一目录，状态由 hook 承载（`useTimer`、`useTasks`）
- `src/features/timer/timerLogic.ts` —— 计时纯逻辑（状态形状、过期结算、长歇判定），不碰 React 与 Tauri，`npm test` 测的就是它
- `src/features/timer/rainSound.ts` —— 听雨：WebAudio 合成的雨声与磬，零音频资产；雨势函数 `rainIntensity()` 让画面上的雨与听见的雨共用同一个数
- `src/components/{Clock,CompactBar}.tsx` —— 逐字定宽的倒计时（整幅与小窗共用）、收成一条的小窗
- `src/lib/db.ts` —— 唯一数据访问层，不依赖 UI；`types.ts` 是数据契约
- **口径只有一条**：「炷」只数功成，「时长」算功成 + 截课（弃课不入库）。SQL 谓词统一取 `db.ts` 的 `countedFocus()`，别在各查询里各写一遍
- 删日课会把它名下的历史并入「自在课」，所以已竟的靠折叠收起、不靠删
- `App.tsx` 的 `main` 是 `overflow-clip` + `min-h-0`，别改回 `overflow-hidden`：雨层斜着伸出纸面，`overflow-hidden` 的盒子仍可被焦点或脚本滚动，会把倒计时顶出视野；而 `clip` 之后必须配 `min-h-0`，否则内容一长 `main` 被撑高、盖住页脚
- `src/components/{Masthead,FooterBar}.tsx` —— 全局常驻刊头/页脚，任何新页活在两界之间
- `src/components/MountainScene.tsx` —— 空山画幅与雨层，纯代码绘制、零图片资产；导出 `MountainRange`（弹性带里的山）、`Rain`、`ridgePath`、`InkWashFilter`（检历山峦图复用）
- `src/components/InkRing.tsx` —— 朱笔圈点，套在选中的字上（时长、设色）
- `src/lib/useTheme.ts` —— 三种设色（花青默认/水墨/浅绛），即 `html[data-theme]`，存 `localStorage`（`ff-theme`）
- `src/lib/useToday.ts` —— 今日日期，跨零点自动更新；刊头、页脚、检历共用
- `src/lib/useHourBand.ts` —— 晨/昼/暮/夜，只用来偏纸色、决定出不出月
- **相位与时辰只改变量**：根节点挂 `data-phase` / `data-paused` / `data-hour`，场景各图层读 `--op-*` 自己过渡；计时状态机不认识画面
- **原生能力走事件**：前端 `emit("toggle-compact")` → Rust 改窗口 → `compact-changed` 回来换版式；托盘菜单和页脚的「收窗」进同一个函数。窗口两种形态的尺寸常量在 `lib.rs`
- **窗口藏起来 ≠ WebView 知道**：Tauri 的 `hide()` 只藏窗口，WebView2 仍按「可见」运行，雾带与雨层会在幕后逐帧重绘——实测藏进托盘后闲置也占约两成个核。所以隐/显一律走 `set_shown()`：它发 `shown-changed`，前端挂 `data-hidden` 让 CSS 暂停全部动画，`TimerView` 在藏着时让雨势取常量（否则每 250ms 改一次变量，整片雨层照样重绘）。别在别处直接调 `show()` / `hide()`
- 反过来，也正因为 WebView2 没被告知隐藏，Chromium 的后台定时器节流不生效：实测藏着超过 5 分钟，计时照常走、到点 1 秒内换相。若将来改成连 WebView 一起藏，就得把「到点」交给 Rust 侧盯着
- **原生能力失败不挡启动**：快捷键被别的应用占着、自启写不进，只 `eprintln!`，少一个入口而已，不该起不来
- **听得见的雨与看得见的雨是同一场**：两处都只读 `rainIntensity()`，改雨势只改这一个数
- **偏好分两处**：开机自启在 Rust 侧的 `settings.json`（`app_config_dir`，托盘菜单要读写它）；界面偏好在 `localStorage`（`ff-theme`、`ff-sound`、`ff-timer-state`）
- **自启项的值名必须与 `productName` 同为 `FocusFlow`**（`lib.rs` 里 `app_name` 传的就是它）：NSIS 卸载器按产品名清这条 `HKCU\...\Run` 值，改名就会卸载后留残留
- 文案一律历书口径：中文数字 `cnNum`、「N 炷」、「已燃 X 成」、四相宜忌词表（题款用）
- **`DESIGN.md` 是视觉唯一权威**：改界面前先读。不给控件铺实色底、不引入环形进度条/百分比/时间条、深色底、弥散阴影、非整数 px 字号、图片资产

## Tauri 权限

`src-tauri/capabilities/default.json` 控制前端能调哪些原生能力。已开的非默认项：

- `sql:allow-execute` —— **写库必需**，`sql:default` 只有读权限，缺了它所有增删改静默失败
- `core:window:allow-set-title` —— 窗口标题倒计时，`core:window:default` 不含此项
- `core:window:allow-start-dragging` —— 小窗没有标题栏，靠 `data-tauri-drag-region="deep"` 拖动。**不带值的属性只认直接点在元素本身上**，点在子元素上不算——写成不带值，按住数字就拖不动

补充能力前先确认该权限是否已在插件默认集内：默认集定义在各 `tauri-plugin-*` crate 的 `permissions/default.toml`，本地构建后也会聚合进 `src-tauri/gen/schemas/acl-manifests.json`（该目录由构建生成，不入库）。

## 当前状态与下一步

- 已完成：15/25/45 分三档计时（idle → focus ⇄ paused → break 循环）、暂停/弃课/截课、绑定日课、任务增删改、近十四日检历、托盘常驻、窗口标题实时倒计时
- 已完成：空格快捷键（起课/暂停/续课）、托盘菜单控计时（暂停·继续 / 截课）、单实例锁、删除日课二次确认、弃课二次确认、跨零点自动刷新、重启后超时段补结算
- 已完成：历骨山境改版——空山画幅随相位流转（雨、雾、月、归鸟）、三种设色、时辰纸色、笔迹主钮、朱笔圈点/朱勾/朱线、择课浮层、正满朱框、十四日山峦图
- 已完成：口径拆分（炷数只算功成、时长含截课）、长歇（今日每功成四炷，下一次小憩升为十五分钟；歇完不自动接课）、检历「诸课」（近十四日各日课的炷数与时长）、已竟日课折叠、vitest 纯逻辑测试
- 已完成（0.2.0）：听雨（合成雨声与一声磬，页脚开关，默认开）、全局快捷键 Ctrl+Alt+Space、收成置顶小窗、托盘勾选开机自启、朱印应用图标、NSIS 安装包
- 下一步按 PRODUCT.md 的五步路线：第 1 步已完，第 2 步是设置页与首次启动引导
- 未做：设置页（时长 / 休息 / 长歇 / 快捷键 / 声音 / 自启——长歇的「四炷 / 一刻钟」与快捷键目前是代码常量）、手账页（刊头不放占位，做成再放回）
- 路线之外暂缓：日课手动排序与预估炷数；导出/备份不靠卡点，记满一个月时必须做
- 计时基于 `startAt` 时间戳推算，切后台或重启不走时；进行中会话存 `localStorage`（`ff-timer-state`）
- 关闭窗口 = 隐藏到托盘、计时继续；退出走托盘菜单。改窗口行为前先确认这是有意设计
- 段结束写库走 `persistSession()`：**先推进状态再异步入库**，写库失败不得阻塞换相（否则会卡在 00:00 反复重试）
