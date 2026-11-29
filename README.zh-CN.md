# Meeting Notes

[English](README.md) | **简体中文**

> 面向 **Google Antigravity** 的本地会议录制、双轨说话人时间线与结构化 Markdown 会议纪要插件（MCP App + Skill + Native Swift Recorder）。

> [!IMPORTANT]
> **音频录制仅支持 macOS 14.2+（macOS Only）**
> 本项目底层音频采集深度依赖 **macOS Core Audio Process Tap**、**AVFoundation** 与 **Swift**（`MeetingRecorder.app`）。在 Windows 或 Linux 上可安全启动 MCP Server 并浏览、搜索与编辑已有历史纪要与逐字稿，界面会提示「仅支持 macOS」，不会崩溃；**本地实时录音与原音采集需要 macOS 14.2+ 与 Xcode Command Line Tools**。

---

## 界面预览（UI Preview）

> 下方样例截图全部使用虚构英文示例数据生成，用于展示录制面板与结构化纪要详情视图。

| 实时录制与设备状态面板 | 会议纪要、参会人员与在线编辑 |
| :---: | :---: |
| <img src="docs/preview-live.png" alt="Meeting Notes Live Recorder UI" width="380" /> | <img src="docs/preview-notes.png" alt="Meeting Notes Detail & Notes UI" width="380" /> |

---

## 环境要求（Requirements）

- **操作系统（录音功能）**：macOS 14.2（Sonoma）或更高版本
- **编译工具链**：Xcode Command Line Tools（`xcode-select --install`，含 Swift 与 `cc` / `codesign`）
- **运行时**：Node.js 22+
- **宿主客户端**：Google Antigravity（支持插件、MCP Apps 侧边栏与 Skills）

---

## 核心特性

- **零预编译未签名二进制（Marketplace Ready / 方案 B）**：
  - 插件分发包（`npm run build:plugin`）仅包含前端单页 HTML（`plugin/ui/app.html`）、可执行 MCP Server（`plugin/scripts/meeting-mcp-server.mjs`）、Skill 与可读 Swift/C 源码（`plugin/sources/`），**不随包分发未签名 `.app` 或 `.node` 二进制**。
  - 首次在 macOS 侧边栏使用时，点击 **Initialize Local Recorder（初始化本机录音组件）**，插件会在 `${PLUGIN_DATA}/bin/` 中本机编译并签名 `MeetingRecorder.app`（及可选原生安全文件模块 `safe_openat.node`），彻底避免跨机 Gatekeeper 拦截与签名失效。
  - 内置纯 Node.js 安全降级实现，即使未编译 `safe_openat.node` 或运行在非 macOS 环境也能安全启动与防符号链接读写。
- **双轨 / 单轨录制、双轨软静音与耳机切换恢复**：
  - **双轨模式（`dual`）**：同步采集全局系统音频（对方）与本地麦克风（我方），兼容 Zoom、Google Meet、Teams、飞书、腾讯会议及浏览器会议；生成混音（`mix_*.m4a`）、分轨（`mic_*.m4a`、`remote_*.m4a`）和说话人时间线（`timelines/chunk_*.json`）。
  - **双轨麦克风软静音**：支持在双轨录前预设或录制中途随时一键静音/取消静音麦克风（约 10ms 无爆音淡入淡出），保持系统音频连续录制且不破坏双轨时间轴。
  - **耳机 / 蓝牙设备切换加固**：实时监听默认输入/输出设备、`kAudioTapPropertyFormat` 与采样率变更，支持渐进退避重连（~4.5–4.8s），平稳应对扬声器与有线/蓝牙耳机（A2DP/HFP）切换。
  - **仅麦克风模式（`mic`）**：适用于线下沟通或个人语音速记。
- **参会人员管理、输入记忆与会后快速校对**：
  - 录前或会后详情页均可增删参会人员名单（独立保存在 `participants.json`），历史输入自动记忆于本机 `settings.json` 供输入补全。
  - 首次转写自动将参会人作为人名纠偏词典；会后补填参会人可一键点击「**按参会人修正纪要**」（纯文本快速校对，不重听 `.m4a` 音频，已清理原音频的历史会议也能修正）。
- **会议纪要与逐字稿在线编辑（含批量替换）**：
  - 详情页直接支持 Markdown 编辑与预览切换，内置「**查找 → 替换为 → 全部替换**」，修改人名/术语时可一键同步替换 `transcript.md` 中的匹配项。
- **双语切换（EN / 中）与全局视图兼容**：
  - 顶栏支持 **EN / 中** 切换（默认英文 `en`）；从对话右侧边栏「`+ → Meeting Notes`」打开可一键拉起新独立会话生成纪要，从左侧边栏全局视图打开时提供明确提示并直接复制生成指令。
- **完整 GFM Markdown 渲染与原音频留存策略**：
  - 支持 Alerts、行动项表格、任务清单、代码块与深浅色自适应；支持「永久保留」「生成纪要后自动清理」「保留 7 天」留存策略，绝不自动删除未转写原音。

---

## 快速安装（Quick Start）

> 在 **macOS 14.2+** 终端中执行以下命令安装插件（插件目录默认为 `~/.gemini/config/plugins/meeting-notes`，Manifest `name` 为 `meeting-notes`，显示名 `Meeting Notes`）：

```bash
git clone https://github.com/nolinsun/meeting-notes.git
cd meeting-notes
npm install

# 可选（推荐）：创建本机代码签名证书 "Local Meeting Recorder"
# 可帮助 macOS TCC 在重建或升级后尽量保留麦克风/系统录音权限
bash recorder-macos/scripts/setup-local-cert.sh

# 方式 A：标准开发安装（本机全量编译 UI、MCP Server、原生扩展与 MeetingRecorder.app，并原子安装）
npm run install:plugin

# 方式 B：纯粹按 Marketplace / 方案 B 打包安装（不预置 plugin/bin 二进制，由侧边栏首次点击本机编译）
bash scripts/install-plugin.sh --option-b
```

安装完成后，在 Google Antigravity 右侧边栏 **「+」菜单**（或左侧全局面板）打开 **Meeting Notes**，或直接对 Agent 说：

- `Open the Meeting Notes side pane and start recording a meeting`
- `整理最近一场会议并生成结构化纪要和待办事项`

---

## macOS 权限配置

首次录制前，请在 macOS **系统设置 → 隐私与安全性** 中为 `MeetingRecorder` 开启：

1. **麦克风**（双轨与仅麦克风模式均必需）。
2. **录屏与系统录音 → 仅系统音频录制（System Audio Recording Only）**（双轨模式必需）。

> [!TIP]
> 侧边栏「Audio Permissions & Devices / 音频权限与设备」面板提供权限检测、隐私设置直达与「重启并重检」按钮，可随时排查系统音频与麦克风权限。

---

## 项目结构

```text
meeting-notes/
├── docs/                      # README 示例英文界面截图（无真实隐私数据）
│   ├── preview-live.png
│   └── preview-notes.png
├── recorder-macos/            # macOS Swift 音频采集守护进程源码 (macOS 14.2+)
│   ├── Package.swift          # Swift Package 清单 (.macOS("14.2"))
│   ├── Sources/MeetingRecorder/
│   └── scripts/               # "Local Meeting Recorder" 本地签名证书与 .app 打包脚本
├── mcp-server/                # MCP Server 与原生安全文件 I/O 模块（含纯 Node 降级）
│   ├── native/                # safe_openat.c + swift_u64.swift
│   ├── scripts/               # test-native-fallback.mjs 单元测试
│   └── src/                   # config / native / runtimeSetup / daemon / store / index
├── ui/                        # MCP App 前端（单文件打包至 plugin/ui/app.html）
│   ├── src/                   # app.ts、i18n.ts (EN/中)、markdown.ts、styles.css
│   └── scripts/               # build-ui.mjs 与 test-markdown.mjs
├── plugin/                    # Antigravity 插件 Manifest、Skill、可执行脚本与随附源码
│   ├── plugin.json            # name: "meeting-notes", displayName: "Meeting Notes", v0.5.0
│   ├── mcp_config.json        # 启动 ${PLUGIN_ROOT}/scripts/meeting-mcp-server.mjs
│   ├── README.md              # Marketplace 英文说明文档
│   ├── assets/logo.svg        # 插件图标
│   ├── skills/meeting-notes/  # 会议转写、参会人校对与结构化纪要生成 Skill
│   ├── scripts/               # (构建产物) meeting-mcp-server.mjs
│   ├── sources/               # (构建产物) 随包同步的 recorder-macos/ 与 native/ 源码
│   └── ui/app.html            # (构建产物) 单文件 UI HTML
├── scripts/
│   ├── sync-plugin-sources.mjs# 同步可编译源码至 plugin/sources/
│   └── install-plugin.sh      # 原子安装至 ~/.gemini/config/plugins/meeting-notes（支持 --dest / --option-b）
└── package.json
```

---

## 开发与校验命令

```bash
# TypeScript 类型检查
npm run typecheck

# 运行 Markdown 渲染器与纯 Node 安全降级/存储测试
npm test

# 仅生成无二进制的 Marketplace/方案 B 插件包 (UI + scripts/ + sources/)
npm run build:plugin

# 全量构建（包含本机 safe_openat.node 与 MeetingRecorder.app）
npm run build

# 使用 Antigravity CLI 严格校验插件结构
agy plugin validate ./plugin --strict
```

---

## 隐私与许可（Privacy & License）

- **本地数据目录**：在 Antigravity 插件环境下，所有录音、时间线、参会人、逐字稿与会议纪要均保存在本机 `${PLUGIN_DATA}`（默认 `~/.gemini/antigravity/plugin_data/meeting-notes/`；独立启动时默认 `~/Library/Application Support/MeetingNotes/`），不上传任何第三方录音云。
- **开源协议**：本项目基于 [MIT License](LICENSE) 开源。
