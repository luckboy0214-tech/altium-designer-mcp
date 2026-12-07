# Altium Designer MCP Server (`altium-designer-mcp`)

> **Zero-dependency Model Context Protocol (MCP) server for Altium Designer (AD22–AD25 / ProAD24)** — combining fast offline `.PrjPcb` / BOM / DRC / Netlist inspection with live `DelphiScript` (`-RScriptingSystem:RunScript`) PCB automation, component placement, DRC triggering, and 3D STEP export for seamless ECAD-MCAD co-design from AI agents (Antigravity, Claude Desktop, Cursor, etc.).

[![MCP Protocol](https://img.shields.io/badge/MCP-2024--11--05%20%7C%202025--03--26-blue)](https://modelcontextprotocol.io)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18.0-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Altium Designer](https://img.shields.io/badge/Altium%20Designer-AD22--AD25%20%7C%20DelphiScript-A5915F)](https://www.altium.com)
[![Dependencies](https://img.shields.io/badge/npm%20dependencies-0-brightgreen)](#-核心特性)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## 核心特性

- **零外部 npm 依赖**：纯 Node.js ESM 实现完整 MCP JSON-RPC 2.0 Stdio 运行时，克隆即用，无需 `npm install`。
- **双模式架构（离线解析 + 实时 DelphiScript 桥接）**：
  - **离线模式**（无需打开 Altium Designer）：直接递归扫描工程文件、解析 `.PrjPcb` 文档清单/参数/变体，以及读取分析 BOM (`.csv`)、贴片坐标、DRC 报告与网表 (`.net`)。
  - **实时模式**：通过 Altium 官方内置脚本引擎 `-RScriptingSystem:RunScript` 驱动 [`bridge/AltiumMCPBridge.pas`](bridge/AltiumMCPBridge.pas)，无需安装第三方插件即可操作正在运行的 `X2.EXE`。
- **毫米坐标直接驱动**：读取板框尺寸、导出全板器件清单（位号/封装/XY/旋转/顶底层）、按位号精准移动旋转器件、触发在线 DRC 及一键导出 3D `.STEP` 文件。
- **支持任意自定义 DelphiScript**：通过 `run_delphiscript` 工具可直接触发团队已有的 `.PrjScr` / `.pas` 批处理自动化脚本。
- **原生联动 SOLIDWORKS 实现 ECAD ↔ MCAD 机电协同**：配合兄弟仓库 [**`solidworks-mcp`**](https://github.com/luckboy0214-tech/solidworks-mcp)，可让 AI 自动导出 Altium 3D PCB `.STEP` 并在 SOLIDWORKS 中导入、测绘最高器件包络并生成带注塑拔模的配套外壳。

---

## 系统架构

```mermaid
flowchart LR
    A["AI Client<br/>(Antigravity / Claude / Cursor)"] <-->|"JSON-RPC 2.0<br/>Stdio"| B["server.mjs<br/>(Zero-Dep MCP Server)"]
    B -->|"Offline Parser"| C[".PrjPcb / BOM / DRC<br/>/ Netlist Files"]
    B -->|"UTF-8 Mailbox<br/>request.txt -> response.json"| D["bridge/AltiumMCPBridge.pas<br/>(DelphiScript Bridge)"]
    D <-->|"X2.EXE -RScriptingSystem:RunScript"| E["Altium Designer<br/>(Active .PcbDoc / .SchDoc)"]
    E -.->|"3D .STEP Export"| F["SOLIDWORKS MCP (solidworks-mcp)<br/>(ECAD-MCAD Co-Design)"]
```

技术细节见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

---

## 环境要求

- **操作系统**：Windows 10 / 11 (64-bit)
- **EDA 软件**：Altium Designer（支持 AD22 / AD23 / AD24 / ProAD24 / AD25，主程序 `X2.EXE`）
- **运行时**：Node.js `>= 18.0.0`（推荐 Node.js 20 / 22 / 24）

---

## 快速开始

### 1. 克隆仓库

```bash
git clone https://github.com/luckboy0214-tech/altium-designer-mcp.git
cd altium-designer-mcp
```

### 2. 本地自检（验证 MCP 协议与桥接脚本就绪）

```powershell
npm run verify
# 或
node verify.mjs
```

输出 `Altium Designer MCP verification PASSED!` 且 `toolCount: 13`、`bridgeExists: true` 即表示就绪。

### 3. 接入 AI 客户端

#### Antigravity (`~/.gemini/config/mcp_config.json`)

```json
{
  "mcpServers": {
    "altium-designer": {
      "command": "node",
      "args": [
        "C:\\path\\to\\altium-designer-mcp\\server.mjs"
      ],
      "env": {
        "ALTIUM_DIR": "C:\\Program Files\\Altium\\AD24",
        "ALTIUM_EXE": "C:\\Program Files\\Altium\\AD24\\X2.EXE"
      }
    }
  }
}
```

> **自定义安装路径**：如果你的 Altium Designer 安装在非默认目录（例如 `F:\Program Files (x86)\ad\ProAD24`），只需修改 `env` 中的 `ALTIUM_DIR` 与 `ALTIUM_EXE` 即可；若未设置，服务会自动探测常见的 `C:\Program Files\Altium\AD22–AD25` 目录。

#### Claude Desktop (`%APPDATA%\Claude\claude_desktop_config.json`) / Cursor (`.cursor/mcp.json`)

使用相同的 `mcpServers` 配置片段（参见 [`mcp_config.example.json`](mcp_config.example.json)），保存后重启客户端即可。

---

## 工具列表（13 个 Tools + 1 个 Resource）

| # | 工具名 | 模式 | 说明 |
|---:|---|---|---|
| 1 | `altium_status` | 离线/实时 | 检查 `X2.EXE` 安装路径、运行进程 PID、窗口标题、内存占用与 DelphiScript 桥接状态 |
| 2 | `launch_altium` | 实时 | 启动 Altium Designer (`X2.EXE`)，并可选直接打开指定的 `.PrjPcb` / `.PcbDoc` / `.SchDoc` |
| 3 | `open_document` | 实时 | 在当前 Altium 实例中打开指定工程、原理图、PCB、库文件或 `.OutJob` |
| 4 | `list_project_files` | 离线 | 递归扫描目录下的 `.PrjPcb`, `.SchDoc`, `.PcbDoc`, `.SchLib`, `.PcbLib`, `.OutJob`, `.step`, `.csv`, `.drc`, `.net` |
| 5 | `inspect_project` | 离线 | 解析 `.PrjPcb` 工程文件，返回关联文档路径、存在性检查、工程参数与变体 |
| 6 | `inspect_output_reports` | 离线 | 读取并摘要分析 BOM (`.csv`/`.tsv`)、贴片坐标、DRC 报告 (`.drc`/`.html`/`.txt`) 或网表 (`.net`) |
| 7 | `get_active_pcb_info` | 实时桥接 | 读取当前激活 `.PcbDoc` 的板框尺寸 (`mm`)、信号层数、器件/网络/走线/过孔/焊盘统计 |
| 8 | `extract_pcb_components` | 实时桥接 | 提取当前 PCB 全部器件的位号、封装、Comment、X/Y (`mm`) 坐标、旋转角与顶/底层 |
| 9 | `extract_pcb_nets` | 实时桥接 | 提取当前 PCB 全部电气网络名称列表 |
| 10 | `move_pcb_component` | 实时桥接 | 按位号（如 `U1`, `R12`）精准移动到指定 `(x_mm, y_mm)` 坐标、设置旋转角度或切换顶/底层 |
| 11 | `run_drc_check` | 实时桥接 | 触发当前激活 `.PcbDoc` 的在线 DRC 设计规则检查 |
| 12 | `export_pcb_step` | 实时桥接 | 将当前 PCB 导出为 3D `.STEP` 模型文件 |
| 13 | `run_delphiscript` | 实时桥接 | 在当前 Altium 会话中执行任意自定义 `.PrjScr` / `.pas` DelphiScript 过程 |

- **MCP Resource**：`altium://status` — 返回当前 Altium Designer 安装与进程状态的实时 JSON。

---

## ECAD ↔ MCAD 机电协同工作流（联动 `solidworks-mcp`）

同时配置本仓库与 [**`solidworks-mcp`**](https://github.com/luckboy0214-tech/solidworks-mcp) 后，你可以直接用一句自然语言让 AI 打通电路板与机械结构：

> 1. 调用 `altium-designer` 的 `get_active_pcb_info` 读取当前 PCB 板框尺寸，并调用 `export_pcb_step` 导出到 `D:\work\board.step`。
> 2. 调用 `solidworks-mcp` 的 `open_cad_document` 直接导入 `D:\work\board.step`，通过 `get_active_model_info` 测量最高元器件 Z 轴高度。
> 3. 自动生成匹配该 PCB 尺寸、带 `1.0° / 1.5°` 注塑拔模与 USB 精准开孔的 3D 外壳零件并导出 `.STEP` 回传校核。

---

## 内置通用 Agent Skill（`altium-pcb-workflow`）

本仓库内置了一套适用于**任意硬件/PCB 项目**的通用工作流 Skill：[`skills/altium-pcb-workflow/`](skills/altium-pcb-workflow/SKILL.md)，按真实硬件研发逻辑指导 AI 作业：

- **分步骤边聊边确认**：在动板前分轮确认工程路径、坐标原点、板厂 DFM 能力、安规爬电距离与不可挪动的结构锁定器件清单；
- **先建基线、改后必跑 DRC**：离线优先体检，实时改动前先拍板框/器件/网络快照，任何改动后强制执行 DRC 并按 P0/P1/P2 分级汇报；
- **内置硬件速查与脚本范式**：[`references/pcb-dfm-safety-checklist.md`](skills/altium-pcb-workflow/references/pcb-dfm-safety-checklist.md) 与 [`references/delphiscript-patterns.md`](skills/altium-pcb-workflow/references/delphiscript-patterns.md)。

**安装 Skill 到全局（跨所有项目通用）**：将 `skills/altium-pcb-workflow/` 复制到 `~/.agents/skills/`（或项目内 `.agents/skills/`）即可被 Antigravity / Claude Code / Codex / Cursor 等 Agent 自动识别。

---

## 目录结构

```text
altium-designer-mcp/
├── server.mjs                          # MCP Stdio 服务入口（13 工具 + 1 资源）
├── lib/
│   └── mcp-stdio.mjs                   # 零依赖 MCP JSON-RPC 2.0 运行时
├── bridge/
│   ├── AltiumMCPBridge.PrjScr          # Altium 脚本工程描述文件
│   └── AltiumMCPBridge.pas             # DelphiScript 实时 PCB 自动化桥接脚本
├── skills/
│   └── altium-pcb-workflow/            # 通用 PCB 工程审查、布局与机电协同 Agent Skill
│       ├── SKILL.md
│       └── references/
│           ├── pcb-dfm-safety-checklist.md
│           └── delphiscript-patterns.md
├── docs/
│   └── ARCHITECTURE.md                 # 离线解析与 DelphiScript IPC 架构详解
├── verify.mjs                          # 端到端 MCP 协议自动化测试脚本
├── mcp_config.example.json             # 客户端配置模板
├── package.json
└── LICENSE
```

---

## 常见问题排查

1. **实时命令提示 `Timed out waiting for Altium DelphiScript bridge response`**
   - 请确认 Altium Designer 中已打开目标 `.PcbDoc` 且处于激活状态；
   - 确认界面没有被未关闭的模态弹窗（如登录框、属性确认框、DRC 弹窗）阻塞；
   - 确认 **AI 客户端与 Altium Designer 处于同一 UAC 权限级别**（建议同为普通用户权限）。
2. **`altium_status` 显示 `exeExists: false`**
   - 在客户端配置 `env` 中显式设置本机 `ALTIUM_DIR` 与 `ALTIUM_EXE` 路径（例如 `F:\Program Files (x86)\ad\ProAD24\X2.EXE`）。

---

## License

[MIT](LICENSE)
