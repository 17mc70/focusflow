# AGENTS.md

## 这是什么

「坐香历」——本地桌面番茄钟（包名 `focusflow`，打包产物 `FocusFlow`），中文界面。视觉世界是「历骨山境」：骨架沿用历书（刊头两种历、页脚朱批「正」字记功、坐/炷/燃的文案口径），中间是一整幅随相位流转的空山——起课前空山、起课落雨、暂停雨住、功成雨霁月出。控件全部退为笔迹、圈点与细线，朱红只作印与朱批。无账号、无网络、无遥测。

## 跑起来

```bash
npm run tauri dev          # 真实桌面窗口（需 Rust + MSVC Build Tools + Windows SDK）
npm run dev                # 仅前端预览 http://localhost:1420，数据库/窗口/通知/托盘全部静默降级
npm run build              # tsc + vite，前端验证
cd src-tauri && cargo check  # Rust 侧验证
```

当前开发机（2026-12）**未装 MSVC Build Tools 与 Windows SDK**：`npm run tauri dev` 会在链接阶段失败（Rust 退而调用 Git 自带的 `link.exe`）。界面验证走 `npm run dev` + `npm run build`；要跑真实窗口先装「使用 C++ 的桌面开发」工作负载。

## 技术栈

React 19 + TypeScript + Vite + Tailwind 4 + shadcn。数据走 Local SQLite（`tauri-plugin-sql`），通知用 `tauri-plugin-notification`；托盘、关闭即隐藏、SQL 迁移都在 `src-tauri/src/lib.rs`。

## 目录与约定

- `src/features/{timer,tasks,stats}/` —— 一功能一目录，状态由 hook 承载（`useTimer`、`useTasks`）
- `src/lib/db.ts` —— 唯一数据访问层，不依赖 UI；`types.ts` 是数据契约
- `src/components/{Masthead,FooterBar}.tsx` —— 全局常驻刊头/页脚，任何新页活在两界之间
- `src/components/MountainScene.tsx` —— 空山画幅与雨层，纯代码绘制、零图片资产；导出 `MountainRange`（弹性带里的山）、`Rain`、`ridgePath`、`InkWashFilter`（检历山峦图复用）
- `src/components/InkRing.tsx` —— 朱笔圈点，套在选中的字上（时长、设色）
- `src/lib/useTheme.ts` —— 三种设色（花青默认/水墨/浅绛），即 `html[data-theme]`，存 `localStorage`（`ff-theme`）
- `src/lib/useToday.ts` —— 今日日期，跨零点自动更新；刊头、页脚、检历共用
- `src/lib/useHourBand.ts` —— 晨/昼/暮/夜，只用来偏纸色、决定出不出月
- **相位与时辰只改变量**：根节点挂 `data-phase` / `data-paused` / `data-hour`，场景各图层读 `--op-*` 自己过渡；计时状态机不认识画面
- 文案一律历书口径：中文数字 `cnNum`、「N 炷」、「已燃 X 成」、四相宜忌词表（题款用）
- **`DESIGN.md` 是视觉唯一权威**：改界面前先读。不给控件铺实色底、不引入环形进度条/百分比/时间条、深色底、弥散阴影、非整数 px 字号、图片资产

## Tauri 权限

`src-tauri/capabilities/default.json` 控制前端能调哪些原生能力。已开的非默认项：

- `sql:allow-execute` —— **写库必需**，`sql:default` 只有读权限，缺了它所有增删改静默失败
- `core:window:allow-set-title` —— 窗口标题倒计时，`core:window:default` 不含此项

补充能力前先确认该权限是否已在插件默认集内：默认集定义在各 `tauri-plugin-*` crate 的 `permissions/default.toml`，本地构建后也会聚合进 `src-tauri/gen/schemas/acl-manifests.json`（该目录由构建生成，不入库）。

## 当前状态与下一步

- 已完成：15/25/45 分三档计时（idle → focus ⇄ paused → break 循环）、暂停/弃课/截课、绑定日课、任务增删改、近十四日检历、托盘常驻、窗口标题实时倒计时
- 已完成：空格快捷键（起课/暂停/续课）、托盘菜单控计时（暂停·继续 / 截课）、单实例锁、删除日课二次确认、弃课二次确认、跨零点自动刷新、重启后超时段补结算
- 已完成：历骨山境改版——空山画幅随相位流转（雨、雾、月、归鸟）、三种设色、时辰纸色、笔迹主钮、朱笔圈点/朱勾/朱线、择课浮层、正满朱框、十四日山峦图
- 未做：手账页（刊头不再放占位，做成再放回）、设置页（时长/休息/通知开关）、白噪音
- 计时基于 `startAt` 时间戳推算，切后台或重启不走时；进行中会话存 `localStorage`（`ff-timer-state`）
- 关闭窗口 = 隐藏到托盘、计时继续；退出走托盘菜单。改窗口行为前先确认这是有意设计
- 段结束写库走 `persistSession()`：**先推进状态再异步入库**，写库失败不得阻塞换相（否则会卡在 00:00 反复重试）
