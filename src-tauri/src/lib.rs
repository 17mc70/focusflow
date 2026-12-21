use std::{
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};

use serde::{Deserialize, Serialize};
use tauri::{
    menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Listener, Manager,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_sql::{Migration, MigrationKind};

/// 窗口两种形态:整幅(960×680,最小 720×560)与收成的一条小窗(320×88,置顶无框)
const EXPANDED: (f64, f64) = (960.0, 680.0);
const EXPANDED_MIN: (f64, f64) = (720.0, 560.0);
const COMPACT: (f64, f64) = (320.0, 88.0);

/// 在任何窗口里起课 / 暂停 / 续课;避开中文输入法占着的 Ctrl+Space、Ctrl+Shift 系。
/// 只是默认值:凡例页上可改,改了的落在 settings.json
const TOGGLE_SHORTCUT: &str = "Ctrl+Alt+Space";

/// 落在 app_config_dir 的少量偏好。开机自启与全局快捷键必须放在 Rust 侧:
/// 一启动就要用,托盘菜单也要读写
#[derive(Serialize, Deserialize)]
struct Settings {
    autostart: bool,
    /// 全局快捷键(global-hotkey 的写法)。旧文件里没有这一项,取默认
    #[serde(default = "default_shortcut")]
    shortcut: String,
}

fn default_shortcut() -> String {
    TOGGLE_SHORTCUT.to_string()
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            autostart: true,
            shortcut: default_shortcut(),
        }
    }
}

fn settings_path(app: &tauri::AppHandle) -> PathBuf {
    app.path().app_config_dir().unwrap_or_default().join("settings.json")
}

fn load_settings(app: &tauri::AppHandle) -> Settings {
    fs::read_to_string(settings_path(app))
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

fn save_settings(app: &tauri::AppHandle, settings: &Settings) {
    if let Some(dir) = settings_path(app).parent() {
        let _ = fs::create_dir_all(dir);
    }
    if let Ok(raw) = serde_json::to_string_pretty(settings) {
        let _ = fs::write(settings_path(app), raw);
    }
}

/// 托盘菜单项的句柄:切换之后要改文字与勾选
struct TrayItems {
    compact: MenuItem<tauri::Wry>,
    autostart: CheckMenuItem<tauri::Wry>,
    /// 山声子菜单的六项:雨、松风、溪、林鸟、草虫、静(见 SOUND_ITEMS)
    sound: Vec<CheckMenuItem<tauri::Wry>>,
}

/// 山声子菜单:与前端 src/lib/soundscape.ts 的 SOUND_CHOICES 对应,末项「静」是 none
const SOUND_ITEMS: [(&str, &str); 6] = [
    ("rain", "雨"),
    ("wind", "松风"),
    ("stream", "溪"),
    ("birds", "林鸟"),
    ("crickets", "草虫"),
    ("none", "静"),
];

/// 勾住山声子菜单里的一项:key 为 "rain"… 或 "none"(静)
fn sync_sound_tray(items: &[CheckMenuItem<tauri::Wry>], key: &str) {
    for (i, (k, _)) in SOUND_ITEMS.iter().enumerate() {
        if let Some(item) = items.get(i) {
            let _ = item.set_checked(*k == key);
        }
    }
}

/// 托盘的勾选跟着偏好走:凡例页上改了,托盘也得说同一句话
fn sync_tray(app: &tauri::AppHandle, settings: &Settings) {
    if let Some(items) = app.try_state::<TrayItems>() {
        let _ = items.autostart.set_checked(settings.autostart);
    }
}

/// 开机自启只有这一处落实:托盘的勾选与凡例页都走它
fn apply_autostart(app: &tauri::AppHandle, enabled: bool) -> Result<Settings, String> {
    if enabled {
        app.autolaunch().enable()
    } else {
        app.autolaunch().disable()
    }
    .map_err(|e| e.to_string())?;
    let settings = Settings {
        autostart: enabled,
        ..load_settings(app)
    };
    save_settings(app, &settings);
    sync_tray(app, &settings);
    let _ = app.emit("settings-changed", &settings);
    Ok(settings)
}

// 凡例页经这三个命令读写 Rust 侧的偏好。应用自己的命令不在能力表里管
#[tauri::command]
fn get_settings(app: tauri::AppHandle) -> Settings {
    load_settings(&app)
}

#[tauri::command]
fn set_autostart(app: tauri::AppHandle, enabled: bool) -> Result<Settings, String> {
    apply_autostart(&app, enabled)
}

/// 换全局快捷键:先放掉旧的,新的占不到就把旧的请回来——不该因为改坏了就没法起课
#[tauri::command]
fn set_shortcut(app: tauri::AppHandle, shortcut: String) -> Result<Settings, String> {
    let current = load_settings(&app).shortcut;
    if shortcut == current {
        return Ok(load_settings(&app));
    }
    let hotkeys = app.global_shortcut();
    let _ = hotkeys.unregister(current.as_str());
    if let Err(e) = hotkeys.register(shortcut.as_str()) {
        let _ = hotkeys.register(current.as_str());
        return Err(e.to_string());
    }
    let settings = Settings {
        shortcut,
        ..load_settings(&app)
    };
    save_settings(&app, &settings);
    let _ = app.emit("settings-changed", &settings);
    Ok(settings)
}

/// 是否收成了小窗;收起之前窗口在哪、多大,展开时还回去
#[derive(Default)]
struct WindowState {
    compact: AtomicBool,
    saved: Mutex<Option<(tauri::PhysicalPosition<i32>, tauri::PhysicalSize<u32>)>>,
}

fn set_compact(app: &tauri::AppHandle, compact: bool) -> tauri::Result<()> {
    use tauri::{LogicalSize, Size};
    let Some(w) = app.get_webview_window("main") else {
        return Ok(());
    };
    let state = app.state::<WindowState>();
    if compact {
        // 记内尺寸:set_size 设的是内尺寸,拿含边框的外尺寸去还原会大出一圈
        *state.saved.lock().unwrap() = Some((w.outer_position()?, w.inner_size()?));
        // 先放开最小尺寸,否则窗口收不到 320×88
        w.set_min_size(Some(Size::Logical(LogicalSize::new(COMPACT.0, COMPACT.1))))?;
        w.set_decorations(false)?;
        w.set_resizable(false)?;
        w.set_always_on_top(true)?;
        w.set_skip_taskbar(true)?;
        w.set_size(Size::Logical(LogicalSize::new(COMPACT.0, COMPACT.1)))?;
    } else {
        w.set_always_on_top(false)?;
        w.set_skip_taskbar(false)?;
        w.set_decorations(true)?;
        w.set_min_size(Some(Size::Logical(LogicalSize::new(
            EXPANDED_MIN.0,
            EXPANDED_MIN.1,
        ))))?;
        w.set_resizable(true)?;
        match *state.saved.lock().unwrap() {
            Some((pos, size)) => {
                w.set_size(Size::Physical(size))?;
                w.set_position(tauri::Position::Physical(pos))?;
            }
            None => w.set_size(Size::Logical(LogicalSize::new(EXPANDED.0, EXPANDED.1)))?,
        }
    }
    state.compact.store(compact, Ordering::SeqCst);
    app.state::<TrayItems>()
        .compact
        .set_text(if compact { "展开窗口" } else { "收成小窗" })?;
    app.emit("compact-changed", compact)
}

/// 窗口藏进托盘 / 从托盘唤回。顺带知会前端:藏着时没人看,画面停摆(见 index.css 的 data-hidden)——
/// 藏起窗口并不会让 WebView2 知道自己看不见了,雾带与雨层会照常在幕后逐帧重绘,空耗两成个核
fn set_shown(app: &tauri::AppHandle, shown: bool) -> tauri::Result<()> {
    let Some(w) = app.get_webview_window("main") else {
        return Ok(());
    };
    if shown {
        w.show()?;
    } else {
        w.hide()?;
    }
    app.emit("shown-changed", shown)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        Migration {
            version: 1,
            description: "create tasks and focus_sessions",
            sql: "CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'todo',
                    created_at TEXT NOT NULL,
                    completed_at TEXT
                  );
                  CREATE TABLE IF NOT EXISTS focus_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
                    mode TEXT NOT NULL,
                    started_at TEXT NOT NULL,
                    ended_at TEXT NOT NULL,
                    planned_seconds INTEGER NOT NULL,
                    actual_seconds INTEGER NOT NULL,
                    status TEXT NOT NULL
                  );
                  CREATE INDEX IF NOT EXISTS idx_focus_sessions_task ON focus_sessions(task_id);
                  CREATE INDEX IF NOT EXISTS idx_focus_sessions_started ON focus_sessions(started_at);",
            kind: MigrationKind::Up,
        },
        // 功课:一炷一笔落在会话上;今日之约与今日不坐按天记
        Migration {
            version: 2,
            description: "session marks and day records",
            sql: "ALTER TABLE focus_sessions ADD COLUMN mark TEXT;
                  CREATE TABLE IF NOT EXISTS day_records (
                    day TEXT PRIMARY KEY,
                    vow INTEGER,
                    rest INTEGER NOT NULL DEFAULT 0
                  );",
            kind: MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        // 必须最先注册:第二个实例启动时聚焦已有窗口并自行退出
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            let _ = set_shown(app, true);
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::Builder::new().app_name("FocusFlow").build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    // 前端监听这个事件,和托盘的「暂停 / 继续」走同一条路
                    if event.state == ShortcutState::Pressed {
                        let _ = app.emit("global-toggle", ());
                    }
                })
                .build(),
        )
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations("sqlite:app.db", migrations)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            get_settings,
            set_autostart,
            set_shortcut
        ])
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "显示坐香历", true, None::<&str>)?;
            let toggle = MenuItem::with_id(app, "toggle", "暂停 / 继续", true, None::<&str>)?;
            let skip = MenuItem::with_id(app, "skip", "截课", true, None::<&str>)?;
            let compact = MenuItem::with_id(app, "compact", "收成小窗", true, None::<&str>)?;
            let settings = load_settings(app.handle());
            // 第一次运行把默认值落盘,偏好从此看得见
            if !settings_path(app.handle()).exists() {
                save_settings(app.handle(), &settings);
            }
            // 快捷键可能被别的应用占着:占不到就只少一个入口,不该起不来
            if let Err(e) = app.global_shortcut().register(settings.shortcut.as_str()) {
                eprintln!("global shortcut {}: {e}", settings.shortcut);
            }
            let autostart =
                CheckMenuItem::with_id(app, "autostart", "开机自启", true, settings.autostart, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            // 山声子菜单:六项单选,勾跟着前端(山声页或托盘)的选择走
            let sound_items: Vec<CheckMenuItem<tauri::Wry>> = SOUND_ITEMS
                .iter()
                .map(|(key, label)| {
                    CheckMenuItem::with_id(app, format!("snd:{key}"), *label, true, false, None::<&str>)
                })
                .collect::<tauri::Result<_>>()?;
            let sound_refs: Vec<&dyn IsMenuItem<tauri::Wry>> =
                sound_items.iter().map(|i| i as &dyn IsMenuItem<tauri::Wry>).collect();
            let sound_menu = Submenu::with_items(app, "山声", true, &sound_refs)?;
            let menu = Menu::with_items(
                app,
                &[&show, &toggle, &skip, &compact, &sound_menu, &autostart, &quit],
            )?;

            // 按偏好落实一次。开发版验完要在托盘里取消勾选,否则登录时会去拉起一个没有前端的调试版
            if let Err(e) = if settings.autostart {
                app.autolaunch().enable()
            } else {
                app.autolaunch().disable()
            } {
                eprintln!("autostart: {e}");
            }

            app.manage(TrayItems {
                compact,
                autostart: autostart.clone(),
                sound: sound_items,
            });
            app.manage(WindowState::default());

            // 页脚的「收窗」字经这个事件请求切换,和托盘菜单走同一个函数
            let handle = app.handle().clone();
            app.listen("toggle-compact", move |_| {
                let next = !handle.state::<WindowState>().compact.load(Ordering::SeqCst);
                if let Err(e) = set_compact(&handle, next) {
                    eprintln!("compact: {e}");
                }
            });

            // 托盘图标:专注时朱印本色,其余退成淡墨——红就是在燃。前端换相时发这个事件
            let handle = app.handle().clone();
            app.listen("tray-focus", move |event| {
                let icon = if event.payload() == "true" {
                    tauri::include_image!("icons/32x32.png")
                } else {
                    tauri::include_image!("icons/tray-ink.png")
                };
                if let Some(tray) = handle.tray_by_id("main") {
                    if let Err(e) = tray.set_icon(Some(icon)) {
                        eprintln!("tray icon: {e}");
                    }
                }
            });

            // 山声页上换了声,托盘子菜单的勾跟着走(前端在挂载与每次改动时发这个事件)
            let handle = app.handle().clone();
            app.listen("soundscape-changed", move |event| {
                #[derive(Deserialize)]
                struct Soundscape {
                    kind: String,
                    on: bool,
                }
                let Ok(s) = serde_json::from_str::<Soundscape>(event.payload()) else {
                    return;
                };
                let key = if s.on { s.kind.as_str() } else { "none" };
                if let Some(items) = handle.try_state::<TrayItems>() {
                    sync_sound_tray(&items.sound, key);
                }
            });

            // 起手是淡墨:前端一挂载就按当前相位发 tray-focus,正在燃的会自己转朱
            TrayIconBuilder::with_id("main")
                .icon(tauri::include_image!("icons/tray-ink.png"))
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Err(e) = set_shown(app, true) {
                            eprintln!("show: {e}");
                        }
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.set_focus();
                        }
                    }
                    // 前端监听这两个事件,窗口藏着也能控计时
                    "toggle" => {
                        let _ = app.emit("tray-toggle", ());
                    }
                    "skip" => {
                        let _ = app.emit("tray-skip", ());
                    }
                    "compact" => {
                        let next = !app.state::<WindowState>().compact.load(Ordering::SeqCst);
                        if let Err(e) = set_compact(app, next) {
                            eprintln!("compact: {e}");
                        }
                    }
                    "autostart" => {
                        // 菜单库派发点击之前已经自己翻过勾选,这里读到的是新状态
                        let item = app.state::<TrayItems>().autostart.clone();
                        let next = item.is_checked().unwrap_or(false);
                        if let Err(e) = apply_autostart(app, next) {
                            eprintln!("autostart: {e}");
                            let _ = item.set_checked(!next);
                        }
                    }
                    id if id.starts_with("snd:") => {
                        // 点了一项就当选中它(菜单库已先翻过勾,这里整组重新勾齐)
                        let key = &id["snd:".len()..];
                        let items = app.state::<TrayItems>();
                        sync_sound_tray(&items.sound, key);
                        let _ = app.emit("tray-sound", key.to_string());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Err(e) = set_shown(tray.app_handle(), true) {
                            eprintln!("show: {e}");
                        }
                        if let Some(w) = tray.app_handle().get_webview_window("main") {
                            let _ = w.set_focus();
                        }
                    }
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // 点关闭按钮时隐藏到托盘而不是退出,计时继续;退出走托盘菜单
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if let Err(e) = set_shown(window.app_handle(), false) {
                    eprintln!("hide: {e}");
                }
                api.prevent_close();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
