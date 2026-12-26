# 千千静听 · 经典复刻版

基于 Electron 复刻的经典千千静听风格音乐播放器，保留金属质感皮肤、浮动独立窗口、LCD 频谱、歌词秀与 10 段均衡器，并加入七彩主题、本地音乐文件管理与 Windows 文件关联。

## 功能特性

- **多窗口独立架构**：播放器、播放列表、歌词秀、均衡器、音乐文件管理、桌面歌词各自是独立的 `BrowserWindow`，可单独拖动、关闭与记忆位置；默认只显示播放器与播放列表。
- **窗口联动**：拖动播放器主窗口时，播放列表按固定相对位置同步跟随，且两个窗口一起提到前端显示，不被其他应用窗口遮挡。
- **七彩主题**：红、橙、黄、绿、青、蓝、紫一键切换，金属边框、LCD 频谱、歌词配色、托盘与各窗口图标同步变化，选择自动记忆。
- **音频播放**：支持 MP3 / FLAC / WAV / M4A / AAC / OGG / APE / OPUS / WMA / AIFF，含实时频谱（峰值保持）、进度与音量、列表循环 / 单曲循环 / 顺序 / 随机、系统媒体键与托盘控制。
- **10 段均衡器**：基于 WebAudio BiquadFilter（60Hz–16kHz）+ 前级放大 + 频响曲线 + 8 种预设，参数跨窗口实时生效。
- **歌词秀**：LRC / 增强 LRC 解析，UTF-8 / GBK 自动识别，同名 `.lrc` 自动载入，卡拉 OK 渐进高亮、自动滚动、时间微调、歌词编辑保存与桌面歌词。
- **播放列表拖放**：把音频文件或文件夹直接拖入播放列表 / 媒体库，按拖入顺序自动追加到列表结尾并去重，不打断当前播放；拖入文件夹会递归扫描其中的音频文件。
- **音乐文件管理**：递归扫描本地音乐目录生成媒体库、搜索排序、按「艺术家 \ 专辑 \ 序号-标题」整理复制（保留原文件与同名歌词）、文件信息查看。
- **图标与文件关联**：基于内嵌专辑封面（无封面则用主题音符）为每首曲目生成独立 `.ico`；安装时提供文件格式选择页，勾选 MP3 / FLAC / WAV / M4A / OGG / APE / LRC 后即关联专属图标与「用千千静听播放」打开方式，也可随时在「音乐文件管理」中一键关联。

## 环境要求

- Node.js 18+
- npm
- Python 3 + Pillow（仅重新生成图标时需要：`pip install pillow`）
- Windows 10/11 x64（NSIS 安装包目标平台）

## 快速开始

```bash
npm install
npm start
```

开发时传音频文件可直接自动加入并播放：

```bash
npm start -- "D:/music/xxx.mp3"
```

> 若终端继承了 `ELECTRON_RUN_AS_NODE=1`，Electron 会以纯 Node 模式启动而不显示窗口，此时需先清除该环境变量（Linux/macOS：`env -u ELECTRON_RUN_AS_NODE npm start`）。
>
> 当前基于 Electron 45（Chromium 156 / Node 24）。自 Electron 42 起 `npm install` 不再通过 postinstall 预下载二进制，首次运行 `npm start` / `npm run dist` 时会按需下载；国内网络可设置 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`，或显式执行 `ELECTRON_MIRROR=... node node_modules/electron/install.js`。

## 构建与发布

```bash
npm run icons   # 重新生成应用图标、七彩主题图标与各音频格式文件图标（需 Pillow）
npm run dist    # 构建 Windows x64 NSIS 安装包，输出到 dist/
```

产物命名规则见 `package.json` 的 `build.win.artifactName`，默认 `千千静听_经典复刻版_<version>_安装包.exe`。

## 目录结构

```text
main.js                       主进程：窗口管理、全局状态、文件扫描/元数据、歌词、图标、文件关联与 IPC 路由
preload.js                    安全 IPC 桥接（contextIsolation）
scripts/gen_icons.py          图标生成脚本（Pillow）
installer/associations.nsh    NSIS 安装/卸载时的文件关联注册表脚本
build/                        应用图标与 build/assets 下的主题图标、格式图标
src/windows/*.html            6 个独立窗口的 HTML 入口
src/css/themes.css            七彩主题 CSS 变量
src/css/base.css              通用皮肤、控件与各窗口样式
src/js/common.js              各渲染进程共享：主题、IPC 总线、弹窗、Toast、滑块等
src/js/lrc-parser.js          LRC 解析器（主进程解析后通过 IPC 下发）
src/js/main-window.js         音频播放、WebAudio 均衡与频谱、LCD 与控制
src/js/playlist-window.js     播放列表 / 媒体库、双击播放、搜索排序、右键菜单
src/js/lyrics-window.js       歌词秀显示、卡拉 OK 高亮、编辑与偏移
src/js/eq-window.js           10 段均衡器面板
src/js/manager-window.js      音乐目录管理、整理、图标与文件关联设置
src/js/desktop-lyrics-window.js  桌面歌词窗口
```

## 二次开发指南

### 架构约定

主进程是**唯一状态中心**，`state` 对象保存队列、媒体库、当前曲目、播放状态、主题、均衡器、歌词与窗口显隐；任何窗口修改数据都通过 IPC 发给主进程，再由主进程广播给所有窗口，避免多窗口状态不一致。

渲染进程通过 `preload.js` 暴露的 `window.tt` 与 `TT` 全局对象通信：

```js
TT.send('event:name', payload);          // 发往主进程 handleBusEvent
TT.onBus(({ event, data }) => { ... });  // 订阅主进程广播
window.tt.state();                       // 获取当前状态快照
window.tt.openFiles();                   // 调用主进程原生能力
```

新增 IPC 消息时，在 `main.js` 的 `handleBusEvent()` 中加 `case`，需要新原生能力时在 `preload.js` 增加 `ipcRenderer.invoke` 包装并在 `main.js` 增加 `ipcMain.handle`。

### 新增一个独立窗口

1. 在 `main.js` 的 `PANELS` 中增加配置项（标题、默认尺寸/坐标、最小尺寸、是否默认显示、是否隐藏任务栏图标）。
2. 新建 `src/windows/<name>.html`，引入 `../css/themes.css`、`../css/base.css`、`../js/common.js` 与自己的 `<name>-window.js`；标题栏拖动使用 `.panel-titlebar`（`-webkit-app-region: drag`），按钮使用 `data-win="minimize|close"`。
3. 新建 `src/js/<name>-window.js`，在 `DOMContentLoaded` 中调用 `const initial = await window.tt.state(); TT.initCommon(initial);` 并注册 `TT.onBus`。
4. 在 `main.js` 的 `buildTrayMenu()` 与主窗口底部工具栏中加入打开/切换该窗口的入口（`TT.send('panel:show', name)` / `panel:toggle`）。
5. 窗口位置、尺寸与显隐由 `createPanel()` 自动持久化到 `settings.json`，无需额外处理。

### 调整默认显示的窗口

修改 `PANELS` 中对应项的 `defaultShow`；已运行过的用户配置会保存在 `%APPDATA%/千千静听/settings.json` 的 `windowVisibility` 字段，开发调试时可删除该文件恢复默认。

### 新增主题

1. 在 `src/css/themes.css` 中为 `[data-theme="<name>"]` 定义整套 CSS 变量（金属边框、LCD 频谱、歌词高亮等）。
2. 在 `main.js` 的 `THEMES` 与 `THEME_LABELS` 中登记主题名与中文名。
3. 在 `scripts/gen_icons.py` 中增加该主题配色，运行 `npm run icons` 生成 `theme-<name>.png/.ico`；托盘、窗口标题图标与曲目默认图标会自动按主题名匹配。

### 修改音频处理与频谱

`src/js/main-window.js` 中 `ensureAudioGraph()` 建立 `MediaElementSource → preamp → 10×BiquadFilter → Analyser → destination` 链路；`applyEq()` 应用均衡参数；`TT.spectrum.setDataProvider()` 提供频谱数据。均衡器窗口通过 `eq:changed` 事件把参数同步给主进程，再由主进程广播到主窗口实时生效。

### 修改歌词解析与显示

`src/js/lrc-parser.js` 导出 `parseLrc(raw)`，由主进程 `main.js` 引用并把解析后的行数组通过 `lyrics:update` 广播给各窗口；编码识别在 `main.js` 的 `decodeLrcBuffer()`（UTF-8 BOM / UTF-8 / GBK）。卡拉 OK 高亮由 `lyrics-window.js` 的 `updateKaraoke()` 通过 `clip-path` 按进度裁剪，CSS 中 `.lyric-line.active .karaoke` 必须与居中底层文字严格对齐（当前用 `left:50%; transform:translateX(-50%); top/bottom:6px`）。

### 修改安装与文件关联

- NSIS 安装选项在 `package.json` 的 `build.nsis`，安装/卸载时写注册表由 `installer/associations.nsh` 完成。
- 运行时「音乐文件管理」里的关联开关走 `main.js` 的 `assoc:apply`，两者需保持一致。
- 更新版本后同步修改 `package.json` 的 `version`，重新 `npm run dist`，并在 GitHub Releases 发布新安装包（GitHub 会清理中文附件名，发布时建议上传 ASCII 文件名）。

### 调试技巧

开发版可开启远程调试端口，用 Chrome DevTools 或 CDP 直接检查任意独立窗口的 DOM 与状态：

```bash
env -u ELECTRON_RUN_AS_NODE ./node_modules/.bin/electron . --remote-debugging-port=9222
# 浏览器打开 http://127.0.0.1:9222/json 查看各窗口页面
```

## 许可

MIT
