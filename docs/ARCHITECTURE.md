# Altium Designer MCP 架构设计详解

本文档说明 `altium-designer-mcp` 如何以**零侵入、免编译 SDK 插件**的方式实现 Altium Designer (AD22–AD25 / ProAD24) 的离线工程分析与实时 PCB 自动化控制。

---

## 1. 为什么采用“离线解析 + DelphiScript CLI 信箱”双模架构？

Altium Designer 的原生二次开发分为两类：
- **C# / Delphi DXP SDK 编译插件**：高度绑定具体主版本号，需要官方 SDK 授权与重新安装扩展。
- **内置 Scripting System (`DelphiScript`)**：所有标准版 Altium Designer 开箱即带，可通过命令行参数直接向已运行的 `X2.EXE` 单实例注入并执行过程：

```text
X2.EXE -RScriptingSystem:RunScript(ProjectName="<path>\AltiumMCPBridge.PrjScr"|ProcName="AltiumMCPBridge.pas>ExecuteCommand")
```

因此本项目采用了最轻量且跨版本最稳定的双模设计：

1. **离线快路径（Node.js 原生解析）**：
   - 递归工程扫描（自动跳过 `History/`、`__Previews/`、`node_modules/`）；
   - `.PrjPcb` INI 结构解析（文档清单、相对路径校验、工程参数与装配变体）；
   - 输出报告摘要（BOM `.csv`、Pick-and-Place、DRC `.drc`/`.html`、网表 `.net`）。
   - 响应延迟 `< 20ms`，无需启动 Altium Designer。

2. **实时 PCB 桥接路径（File Mailbox IPC + DelphiScript）**：
   - `server.mjs` 将操作名与键值对参数写入 `%TEMP%\altium-mcp-bridge\request.txt`；
   - 删除旧的 `response.json`，随后以非阻塞方式向运行中的 `X2.EXE` 触发 `ExecuteCommand`；
   - `AltiumMCPBridge.pas` 在 Altium 主线程内通过 `PCBServer.GetCurrentPCBBoard` 执行 API 调用（查询板框/层栈、遍历 `eComponentObject` / `eNetObject`、在 `PCBServer.PreProcess` / `PostProcess` 事务内移动旋转器件、触发 `PCB:RunDesignRuleCheck` 或导出 3D STEP）；
   - 执行完毕将结构化 JSON 写入 `%TEMP%\altium-mcp-bridge\response.json`，由 `server.mjs` 轮询读取并返回给 MCP 客户端。

---

## 2. 坐标与单位规范

- Altium PCB API 内部采用 **内部坐标单位（10,000 units = 1 mil）**，`AltiumMCPBridge.pas` 内部通过 `CoordToMMs` / `MMsToCoord` 全部以**板原点（`Board.XOrigin` / `Board.YOrigin`）为参考**换算为标准毫米（`mm`）与角度（`deg`），确保 AI 输出与工程师习惯以及 SOLIDWORKS 3D 装配完全一致。

---

## 3. Stdio 协议隔离

`lib/mcp-stdio.mjs` 严格遵守 MCP 规范（支持 `2024-11-05` 与 `2025-03-26`）：
- 所有运行日志仅输出至 `stderr`；
- `stdout` 仅发送单行 JSON-RPC 2.0 报文，防止任何杂项输出污染协议帧。
