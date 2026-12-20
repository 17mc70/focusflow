# 坐香历

桌面的水墨番茄钟：一卷随相位流转的空山。选时长起课，山间落雨；暂停雨住；一炷功成，雨收雾散、朱批「正」字记在页脚。

- **今日**：中轴悬着 118px 倒计时，脚下三重山两条雾带；行楷主钮「坐 / 止 / 续」，朱笔圈点选时长，右缘竖排题款；状态行点开即择课
- **日课**：任务增删改、朱勾勾销、双击改名，每条累计专注时长；已竟的折成一行「已竟 N 课」，点开才展开；页底留一重远山
- **检历**：近十四日连成一排山峦，峰高即当日专注时长，逐日可比；山下「诸课」按时长列出这两周的时间各去了哪
- 画面跟时辰走：纸色晨冷暮暖、夜里左峰挂月；花青 / 水墨 / 浅绛三种设色可切
- **听雨**：起课落雨，越近尾声越稀，暂停雨住；功成一声磬，小憩毕再一声。雨声与磬全由 WebAudio 合成，不带音频资产，页脚可关
- **凡例**：历书里说明体例的那一页，规矩都在这里——三档时长、小憩多久、每逢几炷长歇、长歇多久、全局快捷键、听雨、开机自启。一行一条，择词加朱圈；快捷键点「改」后按下新组合即成，被别的程序占着会告诉你

第一次打开时，今日页的天光里有两行小字提点怎么起课，起过第一炷就消失，不再出现。

空格键起课 / 暂停 / 续课，在任何窗口里按 `Ctrl+Alt+Space` 也是同一个动作（可在凡例里改）。弃课与删日课都走行内二次确认。关闭窗口即隐入托盘——藏在托盘里时山景停笔、计时照走；托盘菜单可直接暂停、继续或截课，也能把窗口收成一条置顶的小窗（只剩时间与相位，整条可拖）；页脚的「收窗」是同一个入口。开机自启默认开，托盘菜单或凡例里可以关。单实例运行，重复启动只会唤回已有窗口。计时跨零点自动刷新，应用关闭期间走完的一段会在下次启动时按真实结束时间补记。

口径只有一条：「炷」只数功成，「时长」算真实坐过的（功成 + 截课），弃课不留痕。今日每功成四炷，接下来那次小憩升为十五分钟的长歇（都是默认值，凡例里可改）；歇完只提醒，不自动接课。

技术栈：Tauri 2 + React 19 + TypeScript + Vite + Tailwind 4。数据存本地 SQLite（`tauri-plugin-sql`），无账号、无网络请求、无遥测。山、雾、雨、月全部代码绘制，雨声与磬全部合成，界面上不带任何图片或音频资产。

## 安装

自己打一个安装包（Windows，NSIS）：

```bash
npm run tauri build -- --bundles nsis   # 产物在 src-tauri/target/release/bundle/nsis/
```

双击 `FocusFlow_<版本>_x64-setup.exe`：向导默认简体中文（也带英文），装给当前用户，不需要管理员权限。四步点完——欢迎、安装位置、安装、完成；最后一屏默认勾着「运行 FocusFlow」与「创建桌面快捷方式」，点「完成」应用就已坐在桌面上。之后从开始菜单或桌面启动，开机自启默认开。卸载走系统的「应用和功能」，会一并清掉开机自启项；专注记录留在数据目录，不随卸载删除。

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
npm test                   # vitest，只测纯逻辑：计时、凡例规矩、快捷键、雨势
cd src-tauri && cargo check
```

## 文档

- [DESIGN.md](DESIGN.md) — 视觉与交互规范（历骨山境、色板、字号阶、空山画幅、组件口径），改界面前先读
- [PRODUCT.md](PRODUCT.md) — 产品定位、用户、能力与约束
- [AGENTS.md](AGENTS.md) — 给下一次会话或接手者的最小上下文

## 数据

SQLite 文件 `app.db` 由 Tauri 数据目录承载，表 `tasks` 与 `focus_sessions`，建表迁移写在 `src-tauri/src/lib.rs`。界面偏好（设色、听雨、凡例上的规矩）与进行中的计时存于 `localStorage`（`ff-theme`、`ff-sound`、`ff-settings`、`ff-timer-state`），重启可恢复进行中的一段；`ff-onboarded` 记着起过第一炷，首启题记从此不再出现。开机自启与全局快捷键存在应用配置目录的 `settings.json`（`com.focusflow.desktop`）。开发版与已安装的正式版共用数据库与 `settings.json`；`localStorage` 按来源分开，各是各的。

前端调用原生能力受 `src-tauri/capabilities/default.json` 约束：数据库写操作需要 `sql:allow-execute`，窗口标题需要 `core:window:allow-set-title`，小窗拖动需要 `core:window:allow-start-dragging`，三者都不在各自插件的默认权限集内。

打包产物名为 `FocusFlow`（`src-tauri/tauri.conf.json` 的 `productName`），窗口标题与界面品牌为「坐香」「坐香历」。应用图标取自 `public/seal.svg` 的朱印，全套尺寸由 `npx tauri icon public/seal.svg` 生成到 `src-tauri/icons/`。

## 许可

[MIT](LICENSE) © 2026 谷凉
