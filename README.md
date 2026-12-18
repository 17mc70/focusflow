# 坐香历

桌面的水墨番茄钟：一卷随相位流转的空山。选时长起课，山间落雨；暂停雨住；一炷功成，雨收雾散、朱批「正」字记在页脚。

- **今日**：中轴悬着 118px 倒计时，脚下三重山两条雾带；行楷主钮「坐 / 止 / 续」，朱笔圈点选时长，右缘竖排题款；状态行点开即择课
- **日课**：任务增删改、朱勾勾销、双击改名，每条累计专注时长；已竟的折成一行「已竟 N 课」，点开才展开；页底留一重远山
- **检历**：近十四日连成一排山峦，峰高即当日专注时长，逐日可比；山下「诸课」按时长列出这两周的时间各去了哪
- 画面跟时辰走：纸色晨冷暮暖、夜里左峰挂月；花青 / 水墨 / 浅绛三种设色可切

空格键起课 / 暂停 / 续课。弃课与删日课都走行内二次确认。关闭窗口即隐入托盘，托盘菜单可直接暂停、继续或截课；单实例运行，重复启动只会唤回已有窗口。计时跨零点自动刷新，应用关闭期间走完的一段会在下次启动时按真实结束时间补记。

口径只有一条：「炷」只数功成，「时长」算真实坐过的（功成 + 截课），弃课不留痕。今日每功成四炷，接下来那次小憩升为十五分钟的长歇；歇完只提醒，不自动接课。

技术栈：Tauri 2 + React 19 + TypeScript + Vite + Tailwind 4。数据存本地 SQLite（`tauri-plugin-sql`），无账号、无网络请求、无遥测。山、雾、雨、月全部代码绘制，不带任何图片资产。

## 运行

```bash
npm install
npm run tauri dev   # 真实桌面窗口，需 Rust、MSVC Build Tools 与 Windows SDK
npm run dev         # 仅前端预览 http://localhost:1420
```

仅前端预览时没有数据库、窗口、通知与托盘，相关调用静默降级，界面可用但数据不落盘。

已有 `npm run dev` 在跑时，先停掉它再起 `tauri dev`：两者都要占 1420 端口。

## 验证

```bash
npm run build              # tsc + vite build
npm test                   # vitest，只测计时纯逻辑
cd src-tauri && cargo check
```

## 文档

- [DESIGN.md](DESIGN.md) — 视觉与交互规范（历骨山境、色板、字号阶、空山画幅、组件口径），改界面前先读
- [PRODUCT.md](PRODUCT.md) — 产品定位、用户、能力与约束
- [AGENTS.md](AGENTS.md) — 给下一次会话或接手者的最小上下文

## 数据

SQLite 文件 `app.db` 由 Tauri 数据目录承载，表 `tasks` 与 `focus_sessions`，建表迁移写在 `src-tauri/src/lib.rs`。计时状态另存于 `localStorage`（键 `ff-timer-state`），重启可恢复进行中的一段。

前端调用原生能力受 `src-tauri/capabilities/default.json` 约束：数据库写操作需要 `sql:allow-execute`，窗口标题需要 `core:window:allow-set-title`，两者都不在各自插件的默认权限集内。

打包产物名为 `FocusFlow`（`src-tauri/tauri.conf.json` 的 `productName`），窗口标题与界面品牌为「坐香」「坐香历」。

## 许可

[MIT](LICENSE) © 2026 谷凉
