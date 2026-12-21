# AGENTS.md

## 这是什么

「坐香历」——本地桌面番茄钟（包名 `focusflow`，打包产物 `FocusFlow`），中文界面。视觉世界是「历骨山境」：骨架沿用历书（刊头两种历、页脚朱批「正」字记功、坐/炷/燃的文案口径），中间是一整幅随相位流转的空山——起课前空山、起课落雨、暂停雨住、功成雨霁月出；这场雨也听得见：雨、风、磬由 WebAudio 合成，林鸟、溪、草虫是合法授权的实录（来源见 `CREDITS.md`）。控件全部退为笔迹、圈点与细线，朱红只作印与朱批。无账号、无网络、无遥测。

## 跑起来

```bash
npm run tauri dev          # 真实桌面窗口（需 Rust + MSVC Build Tools + Windows SDK）
npm run dev                # 仅前端预览 http://localhost:1420，数据库/窗口/通知/托盘全部静默降级
npm run build              # tsc + vite，前端验证
npm test                   # vitest，只测纯逻辑：计时、凡例规矩、快捷键、雨势、功课（连续、时辰）
npm run tauri build -- --bundles nsis  # 打安装包，产物在 src-tauri/target/release/bundle/nsis/
cd src-tauri && cargo check  # Rust 侧验证
```

跑真实窗口需要 MSVC Build Tools 与 Windows SDK；缺了它们，`npm run tauri dev` 与 `cargo check` **都会**失败——连依赖的构建脚本、过程宏都链不了（Rust 退而调用 Git 自带的 `link.exe`）。开发机已于 2026-12-18 用 winget 装好（`Microsoft.VisualStudio.2022.BuildTools` + `Microsoft.VisualStudio.Workload.VCTools --includeRecommended`）。

`npm run tauri dev` 会执行 `beforeDevCommand`（即 `npm run dev`）。**若已有 `npm run dev` 在跑**，第二个会因 1420 端口被占而退出，连带 `tauri dev` 失败——先停掉预览服务器，或改成复用它：`node node_modules/@tauri-apps/cli/tauri.js dev --config '{"build":{"beforeDevCommand":null}}'`（`--no-dev-server` 关的是 Tauri 内置静态服务器，不管这个）。

安装包命令行：`FocusFlow_<版本>_x64-setup.exe /S` 静默安装（当前用户、不提权，会建开始菜单与桌面快捷方式，不自动启动）；`/NS` 是**不建快捷方式**而不是不启动，`/R` 才是装完启动。

已安装的正式版是单实例：跑开发版之前先从托盘退出它，否则开发版一启动就只是把正式版的窗口唤到前面。开发版与正式版共用同一个标识（`com.focusflow.desktop`），所以**数据库与 `settings.json` 是同一份**——开发版里改了设置、写了记录，正式版都看得见。**`localStorage` 不共用**：它按来源分开存（开发版 `http://localhost:1420`，正式版 `http://tauri.localhost`），设色、听雨、凡例上的规矩、进行中的计时、首启题记这些各是各的；开发版带着一段旧计时起来是常有的事，先弃掉再测。开机自启默认开，开发版一跑就会把 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\FocusFlow` 指向调试版；验完删掉该值（或经托盘取消勾选），否则登录时会拉起一个没有前端的调试版。从会话的 shell 里直接启动的正式版，可能随会话重启被连带收掉——要留给日常使用，从开始菜单启动，或用 WMI / 任务计划这类脱离会话的方式拉起。

## 技术栈

React 19 + TypeScript + Vite + Tailwind 4。数据走 Local SQLite（`tauri-plugin-sql`），通知用 `tauri-plugin-notification`，全局快捷键用 `tauri-plugin-global-shortcut`，开机自启用 `tauri-plugin-autostart`；托盘、关闭即隐藏、小窗切换、SQL 迁移、开机自启偏好都在 `src-tauri/src/lib.rs`。不引入组件库：控件一律手写，朱不铺底、不加边框按钮。

## 目录与约定

- `src/features/{timer,tasks,stats,settings}/` —— 一功能一目录，状态由 hook 承载（`useTimer`、`useTasks`）
- `src/features/settings/SettingsView.tsx` —— 凡例页：历书里说明体例的那一页，放三档时长、小憩、每逢几炷长歇、长歇、日课（默认的约）、快捷键、听雨、开机自启。一行一条规矩，择词加朱圈（与今日页选时长同一个手法），不设下拉、滑杆、开关
- `src/lib/settings.ts` —— 凡例上规矩的默认值、校验与读取（`ff-settings`）。长歇的各档不与小憩重样：一段歇靠长短认名
- `src/lib/hotkey.ts` —— 按键 → 组合键串（global-hotkey 的写法）与写给人看的名字；`DEFAULT_SHORTCUT` 与 `lib.rs` 的 `TOGGLE_SHORTCUT` 必须一致
- `src/lib/useNativeSettings.ts` —— Rust 侧偏好（`settings.json`：开机自启、快捷键）的读取与修改，经命令 `get_settings` / `set_autostart` / `set_shortcut`
- `src/features/timer/timerLogic.ts` —— 计时纯逻辑（状态形状、过期结算、长歇判定），不碰 React 与 Tauri，`npm test` 测的就是这类纯逻辑
- `src/lib/practice.ts` —— 功课的规矩：连续怎么数（`streakDays`）、最定的时辰怎么算（`bestBand`）、一炷一笔三个字（`MARKS`），纯逻辑，`npm test` 测它
- `src/lib/usePractice.ts` —— 今日之约 / 今日不坐（按天记在 `day_records`）与一炷一笔（`focus_sessions.mark`）的状态。**落印则约定**：坐满后 `setVow` 不再生效；一笔只在歇着时问，起了课就收，重启后把今天最近一炷接回来
- `src/components/MarkChoices.tsx` —— 定 / 散 / 昏三个择词，今日页与小窗共用
- `src/features/timer/rainSound.ts` —— 听雨：WebAudio 合成的雨（雨幕、低层、檐滴、单滴）、松风、引磬与两种磬，加三样合法实录（鸟、溪、虫，`src/assets/sound/*.ogg`，`fetch` + `decodeAudioData`）；雨势 `rainIntensity()` × 阵 `gustAt()` 让画面上的雨与听见的雨共用同一个数；歇时雨霁 `breakLayers()` 按时辰（晨鸟、昼溪、暮风、夜虫）；山声五行见 `soundscape.ts`；实录来源逐条记在 `CREDITS.md`
- `src/components/{Clock,CompactBar}.tsx` —— 逐字定宽的倒计时（整幅与小窗共用）、收成一条的小窗
- `src/lib/db.ts` —— 唯一数据访问层，不依赖 UI；`types.ts` 是数据契约。表：`tasks`、`focus_sessions`（`mark` 一炷一笔）、`day_records`（`day`、`vow` 当日的约、`rest` 今日不坐）；改表就加一条 `Migration`（`lib.rs` 里已有 v1、v2）
- **口径只有一条**：「炷」只数功成，「时长」算功成 + 截课（弃课不入库）。SQL 谓词统一取 `db.ts` 的 `countedFocus()`，别在各查询里各写一遍
- **连续的口径**：「不断」= 当天功成一炷，或明说了今日不坐；今天还没坐就从昨天数（数字早上不归零）。SQL 统一取 `db.ts` 的 `listCountedDays()`。断了只留空白，不提醒、不追问
- **托盘图标走事件**：前端换相时 `emit("tray-focus", focusing)`，Rust 用 `include_image!` 的两张图换（专注朱印本色，其余 `icons/tray-ink.png` 淡墨）；悬停提示前端每秒跟着窗口标题改（`TrayIcon.getById("main").setTooltip`），别在 Rust 侧再设一遍
- 删日课会把它名下的历史并入「自在课」，所以已竟的靠折叠收起、不靠删
- `App.tsx` 的 `main` 是 `overflow-clip` + `min-h-0`，别改回 `overflow-hidden`：雨层斜着伸出纸面，`overflow-hidden` 的盒子仍可被焦点或脚本滚动，会把倒计时顶出视野；而 `clip` 之后必须配 `min-h-0`，否则内容一长 `main` 被撑高、盖住页脚
- `src/components/{Masthead,FooterBar}.tsx` —— 全局常驻刊头/页脚，任何新页活在两界之间
- `src/components/MountainScene.tsx` —— 空山画幅与雨层，纯代码绘制、零图片资产；导出 `MountainRange`（弹性带里的山）、`Rain`、`ridgePath`、`InkWashFilter`（检历山峦图复用）
- `src/components/InkRing.tsx` —— 朱笔圈点，套在选中的字上（时长、设色、凡例的择词）
- `src/lib/useTheme.ts` —— 三种设色（花青默认/水墨/浅绛），即 `html[data-theme]`，存 `localStorage`（`ff-theme`）
- `src/lib/useToday.ts` —— 今日日期，跨零点自动更新；刊头、页脚、检历共用
- `src/lib/useHourBand.ts` —— 晨/昼/暮/夜，只用来偏纸色、决定出不出月
- **相位与时辰只改变量**：根节点挂 `data-phase` / `data-paused` / `data-hour`，场景各图层读 `--op-*` 自己过渡；计时状态机不认识画面
- **原生能力走事件**：不要回值的走事件——前端 `emit("toggle-compact")` → Rust 改窗口 → `compact-changed` 回来换版式；托盘菜单和页脚的「收窗」进同一个函数。窗口两种形态的尺寸常量在 `lib.rs`
- **要回值的原生调用走命令**：`invoke("set_shortcut", …)` 这类要拿成功与否的，用 `#[tauri::command]` + `generate_handler!`。应用自己的命令**不受能力表约束**（只有插件命令要），已在真实窗口里验过
- **开机自启只有一处落实**：托盘勾选与凡例页都走 `apply_autostart()`，它会同步托盘的勾选并发 `settings-changed`。托盘的勾选项读到的是**新**状态——菜单库（muda）派发点击之前已经自己把勾翻过了，别再取反（0.2.0 里就反过，点了没反应）
- **窗口藏起来 ≠ WebView 知道**：Tauri 的 `hide()` 只藏窗口，WebView2 仍按「可见」运行，雾带与雨层会在幕后逐帧重绘——实测藏进托盘后闲置也占约两成个核。所以隐/显一律走 `set_shown()`：它发 `shown-changed`，前端挂 `data-hidden` 让 CSS 暂停山景动画，`TimerView` 在藏着时让雨势取常量（否则每 250ms 改一次变量，整片雨层照样重绘）。别在别处直接调 `show()` / `hide()`
- 反过来，也正因为 WebView2 没被告知隐藏，Chromium 的后台定时器节流不生效：实测藏着超过 5 分钟，计时照常走、到点 1 秒内换相。若将来改成连 WebView 一起藏，就得把「到点」交给 Rust 侧盯着
- **原生能力失败不挡启动**：快捷键被别的应用占着、自启写不进，只 `eprintln!`，少一个入口而已，不该起不来
- **听得见的雨与看得见的雨是同一场**：两处都只读 `rainIntensity() × gustAt()`，改雨势或改阵只改这一个数。画面上的 `Rain` 用它；`App` 把同一份相位、进度与 `now` 经 `rainSound.setTimer` 报给引擎，引擎内部再乘同一个阵
- **声音两种模式**：计时模式（山声静）——专注落雨、歇时雨霁（`breakLayers` 按时辰）；山声模式——选中的那一声随时能放、专注里按 `soundscapeEnv` 渐收（进度不走包络就不走：暂停冻在那一刻，计时自己的雨仍是暂停雨住），计时的雨与雨霁让位（引磬与磬照响）。`App` 每 250ms 把相位 / 暂停 / 进度 / 阵时刻 / 时辰 / 长歇报给 `rainSound.setTimer`；山声存在 `ff-soundscape`（`kind` + `on`），点一个即响、再点已选中的一声或点「静」停。**闻声（页脚那个字）是总开关**；凡例「声量」三档只乘总响度（`SOUND_VOLUME_MUL`），不动雨势
- **山声页**：`src/features/sound/SoundView.tsx` 与 `src/lib/soundscape.ts`（五行：雨 / 松风 / 溪 / 林鸟 / 草虫 + 静，每行一句小注 `note`）；刊头五个页签：今日 / 日课 / 检历 / 山声 / 凡例。**托盘子菜单「山声 ▸」**（`lib.rs` 的 `SOUND_ITEMS` 必须与 `SOUND_CHOICES` 一一对应）点一项发 `tray-sound`（payload 是 key 或 `"none"`），前端改完选择发 `soundscape-changed`（`{kind, on}`），Rust 整组重勾；CheckMenuItem 被点会先自己翻勾，所以一律整组 `sync_sound_tray` 重设，别取反
- **实录取不出循环**：`swapLayer` 每 18–40 秒换一个从随机相位起的实例、3 秒淡出旧的（`layerVoices` / `layerTimers`），别改回单实例 `loop=true` 直放（溪 30 秒、草虫 10 秒，听久会听出回头）
- **实录只收 CC0 / CC-BY**（不收 SA、NC、ND）；文件放 `src/assets/sound/`，裁成无缝循环（首尾交叉淡化）、48 kHz 立体声 OGG；换文件要同步 `CREDITS.md`（作者、链接、许可、改动）
- **偏好分两处**：开机自启与全局快捷键在 Rust 侧的 `settings.json`（`app_config_dir`，一启动就要用、托盘菜单要读写）；其余界面偏好在 `localStorage`（`ff-theme`、`ff-sound`、`ff-settings`、`ff-timer-state`、`ff-onboarded`、`ff-soundscape`）
- **手写的样式类会压过 Tailwind 工具类**：`.ink-input`、`.choice` 这些不在 `@layer` 里，优先级高于任何工具类，`w-[3ch]`、`px-2` 盖不动它们。要改就加一个修饰类（如 `.ink-input.is-num`、`.choice.is-tight`）
- **别在 setState 的更新函数里读事件对象**：`setState(list => …e.currentTarget.value…)` 的更新函数是稍后才执行的，那时 React 已把事件清空，读到的是 null，整页会崩。先 `const text = e.currentTarget.value` 再更新
- **新界面务必在真实窗口里真操作一遍**：编译与类型检查查不出上面这类运行时错，光看截图也发现不了「一打字就崩」
- **自启项的值名必须与 `productName` 同为 `FocusFlow`**（`lib.rs` 里 `app_name` 传的就是它）：NSIS 卸载器按产品名清这条 `HKCU\...\Run` 值，改名就会卸载后留残留
- 文案一律历书口径：中文数字 `cnNum`、「N 炷」、「已燃 X 成」、四相宜忌词表（题款用）
- **`DESIGN.md` 是视觉唯一权威**：改界面前先读。不给控件铺实色底、不引入环形进度条/百分比/时间条、深色底、弥散阴影、非整数 px 字号、图片资产
- **升版本要同步五处**：`package.json`、`package-lock.json`（顶部与根包各一行）、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock` 里 `focusflow` 那一条、`src-tauri/tauri.conf.json`。漏了不报错，只是悄悄对不上（0.2.0 那次就漏了 lockfile）

## Tauri 权限

`src-tauri/capabilities/default.json` 控制前端能调哪些原生能力。已开的非默认项：

- `sql:allow-execute` —— **写库必需**，`sql:default` 只有读权限，缺了它所有增删改静默失败
- `core:window:allow-set-title` —— 窗口标题倒计时，`core:window:default` 不含此项
- `core:window:allow-start-dragging` —— 小窗没有标题栏，靠 `data-tauri-drag-region="deep"` 拖动。**不带值的属性只认直接点在元素本身上**，点在子元素上不算——写成不带值，按住数字就拖不动

补充能力前先确认该权限是否已在插件默认集内：默认集定义在各 `tauri-plugin-*` crate 的 `permissions/default.toml`，本地构建后也会聚合进 `src-tauri/gen/schemas/acl-manifests.json`（该目录由构建生成，不入库）。

## 在真实窗口里核对的手法

- 起开发版时给 WebView2 开本机调试口：`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9223"`，然后经 CDP（`http://127.0.0.1:9223/json`）求值、截图、仿视口。正式包里没有 Vite 的模块地址，只能走 DOM 与 `window.__TAURI_INTERNALS__.invoke`
- 全局快捷键注册与否，从外部探最可靠：另起一个进程对同一组合 `RegisterHotKey`，回「已被注册」就是应用占着。要验「被别的应用占着」，让那个进程先占住一阵
- 托盘菜单只能真点，CDP 进不去：向应用的 `tray_icon_app` 窗口投递 `6002` + `WM_RBUTTONUP`，菜单会在**当前光标处**弹出；菜单不向界面自动化暴露条目，要向它的 `#32768` 窗口投递方向键与回车。这会挪动用户的光标、在屏幕上弹菜单——**先确认用户已离开键鼠**（`GetLastInputInfo`），边做边看空闲时间，一回来就停，做完把光标放回原处
- 合成的鼠标点击会和用户抢光标，能不用就不用
- 核对用的脚本、日志、截图放在仓库外（`%TEMP%`），一次性、不入库。但**删任何文件之前先向用户报具体路径、范围、方式并取得批准——包括自己刚建的临时脚本**（用户家目录下的约定，临时文件也在其内）

## 当前状态与下一步

- 已完成：15/25/45 分三档计时（idle → focus ⇄ paused → break 循环）、暂停/弃课/截课、绑定日课、任务增删改、近十四日检历、托盘常驻、窗口标题实时倒计时
- 已完成：空格快捷键（起课/暂停/续课）、托盘菜单控计时（暂停·继续 / 截课）、单实例锁、删除日课二次确认、弃课二次确认、跨零点自动刷新、重启后超时段补结算
- 已完成：历骨山境改版——空山画幅随相位流转（雨、雾、月、归鸟）、三种设色、时辰纸色、笔迹主钮、朱笔圈点/朱勾/朱线、择课浮层、正满朱框、十四日山峦图
- 已完成：口径拆分（炷数只算功成、时长含截课）、长歇（今日每功成四炷，下一次小憩升为十五分钟；歇完不自动接课）、检历「诸课」（近十四日各日课的炷数与时长）、已竟日课折叠、vitest 纯逻辑测试
- 已完成（0.2.0）：听雨（合成雨声与一声磬，页脚开关，默认开）、全局快捷键 Ctrl+Alt+Space、收成置顶小窗、托盘勾选开机自启、朱印应用图标、NSIS 安装包
- 已完成（0.3.0）：凡例页——三档时长（五至九十分，三格底线输入）、小憩、每逢几炷长歇、长歇、快捷键（在页上按下新组合即改，被占会提示并可还原）、听雨、开机自启；首启题记——第一次起课前今日页天光里的两行小字，起过一炷即逝；修掉托盘「开机自启」点了没反应
- 已完成（0.4.0）：今日之约（页脚择词、凡例「日课」一行、坐满落四字方印「日课功成」、落印则约定）；一炷一笔（定 / 散 / 昏：歇时浮在时长行淡出的位置，歇完挪到主钮左空位，小窗里也问，落库 `mark`）；今日不坐（主钮右空位，检历空心圈）；检历两句「连续 N 日」「最定的时辰」；托盘图标随相位换色（专注朱印本色，其余淡墨）
- 已完成（0.5.0）：听雨变厚——阵（`gustAt`，声画同源）、远近（山间雨幕低层）、单滴（不规则带通短脉冲）；起课一声引磬；歇时雨霁（余滴渐稀、松风、按时辰的鸟 / 溪 / 风 / 虫，晨鸟与夜虫 CC0、溪 CC-BY 3.0，`CREDITS.md`）；实录取不到只是少一层声
- 已完成（0.6.0）：山声——独立一页（刊头第五页签），五行白噪音（雨 / 松风 / 溪 / 晨鸟 / 夜虫）+ 静，点一个即响、随时能放，专注里随进度渐收，响着时计时的雨与雨霁让位；凡例「雨量」改「声量」（轻 / 中 / 响）管五行山声
- 已完成（0.7.0）：山声优化——实录错开相位交叉播放（听不出循环）；托盘子菜单「山声 ▸」六项带勾；再点已选中的一声即停；改名（页脚「闻声」、山声里「林鸟」「草虫」）；暂停冻住山声（不掐断）；每声一句小注
- 托盘七项已在真实窗口里真点过：开机自启（两个方向）、收成小窗 / 展开、窗口藏着时的暂停 / 继续 / 截课 / 显示；只有「退出」没代点
- 还没验过的：开机自启在**真实登录**时能否拉起（装好后还没发生过登录——会话重建过，但查不到相应的登录事件，应用是 12-19 23:10 自己正常退出的，不是崩溃）
- 下一步：第 1、2 步已完；第 3 步「回看与记录」已做今日之约、一炷一笔、连续与今日不坐（0.4.0）。余下的等试用数据出来再定：历的形态（月卷还是月历格）、空心圈与节点的落处、宜忌个性化、某一天里可写的一行。三个工作日的试用约定照旧：每天至少四炷（今日之约默认四炷），之后一起看库里的数据
- 未做：手账并进历，不单开页（刊头不放占位）；页面右侧的滚动条还是系统原样（日课簿、检历、凡例都一样；凡例九行，默认高度下要滚动）
- 路线之外暂缓：日课手动排序与预估炷数；导出/备份不靠卡点，记满一个月时必须做
- 计时基于 `startAt` 时间戳推算，切后台或重启不走时；进行中会话存 `localStorage`（`ff-timer-state`）
- 关闭窗口 = 隐藏到托盘、计时继续；退出走托盘菜单。改窗口行为前先确认这是有意设计
- 段结束写库走 `persistSession()`：**先推进状态再异步入库**，写库失败不得阻塞换相（否则会卡在 00:00 反复重试）
