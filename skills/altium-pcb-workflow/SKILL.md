---
name: altium-pcb-workflow
description: >-
  Universal Altium Designer PCB engineering workflow covering offline .PrjPcb/BOM/DRC/Netlist audit,
  mechanical-constrained component placement, live Design Rule Check (DRC), custom DelphiScript batch
  automation, and 3D STEP ECAD-MCAD handoff via altium-designer-mcp. Use whenever the user asks to
  inspect, review, arrange, check DRC, automate, or export STEP for any Altium Designer project,
  regardless of board type. Enforces progressive step-by-step conversational parameter confirmation
  before modifying any PCB and mandatory DRC verification after edits.
---

# Altium Designer Universal PCB & ECAD-MCAD Workflow (`altium-pcb-workflow`)

A project-agnostic hardware/PCB engineering workflow for **any** Altium Designer project (MCU controllers, power boards, BMS/charging boards, IoT/RF modules, sensor boards, industrial electronics) powered by **`altium-designer-mcp`**.

## Core Engineering Rules

1. **Step-by-step conversational confirmation (分步骤边聊边确认)**: Never modify component positions or run destructive/batch PCB actions without first confirming key mechanical constraints, fab rules, and origin conventions. Ask **1–2 focused questions per turn**, preserve everything the user already provided, and propose clear defaults so the user can confirm effortlessly.
2. **Offline-first, live-when-needed**: Run zero-blocking offline analysis (`list_project_files`, `inspect_project`, `inspect_output_reports`) whenever examining project structure, BOMs, or existing DRC/netlist reports. Only require an open live Altium Designer session when querying/editing an active `.PcbDoc`, triggering online DRC, or exporting 3D `.STEP`.
3. **Read baseline before editing (先建基线、再动手)**: Always snapshot current board dimensions, component coordinates, and nets (`get_active_pcb_info`, `extract_pcb_components`, `extract_pcb_nets`) before moving any component, so every change is auditable and reversible.
4. **Never move mechanically locked parts unapproved**: Mounting holes, USB/Type-C/power connectors, switches, LEDs, displays, and mating headers are **mechanical-driven** — confirm their exact coordinates and origin reference before touching them.
5. **Mandatory post-edit DRC gate**: After any layout/placement modification in Altium Designer, always run `run_drc_check` and classify findings by severity before declaring completion.

---

## Phase 0: Environment Detection & Offline/Live Routing

1. Call `altium_status` to check `X2.EXE` availability, running PID/window title, and DelphiScript bridge readiness (`bridgeExists: true`).
2. Route automatically:
   - **Offline Tasks** (directory scan, `.PrjPcb` structure/missing-doc check, BOM/Pick-and-Place/DRC/Netlist report review): run directly even if `X2.EXE` is not running.
   - **Live PCB Tasks** (board info, component extraction, component placement, online DRC, 3D STEP export, custom DelphiScript): if `X2.EXE` is not running, ask the user before calling `launch_altium` / `open_document`, and remind them to keep the target `.PcbDoc` active with no blocking modal dialog open.

---

## Phase 1: Progressive Conversational Parameter Intake (分步骤边聊边确认)

Skip any round whose details are already known from the user's prompt or from Phase 0 inspection. Ask **1–2 concise questions per turn** with practical defaults:

### Round 1 — Task Goal & Project Path
Confirm only what is missing:
- **Goal**: Project & BOM/DRC health audit / Mechanical-constrained placement & layout refinement / Online DRC troubleshooting / Export 3D `.STEP` for enclosure co-design / Custom DelphiScript batch task.
- **Target Path & Board Basics**: `.PrjPcb` or `.PcbDoc` path (or project folder to scan), board size & coordinate origin convention (bottom-left corner / board center / mounting hole `H1`), layer count (e.g. 2 / 4 / 6 layers), and thickness (e.g. `1.6 mm` / `1.0 mm`).

### Round 2 — Fab DFM & Electrical Safety Constraints (Only for Layout / DRC / Audit Tasks)
Propose defaults based on [references/pcb-dfm-safety-checklist.md](./references/pcb-dfm-safety-checklist.md) and confirm:
- **Board Fab Capabilities** (e.g. JLCPCB / HQPCB standard): Minimum trace/space (`4/4` or `6/6 mil`), minimum via (`0.2/0.4` or `0.3/0.6 mm`), solder mask bridge & silkscreen clearance.
- **Electrical Safety & Partitioning**: High-voltage / AC-DC creepage & clearance slots, power/switching vs analog/RF/MCU domain separation, thermal clearance for inductors/MOSFETs/PMICs or nearby Li-Ion batteries.

### Round 3 — Mechanically Locked Components & Deliverables (Only When Editing or Exporting)
- **Locked Mechanical Parts**: Confirm designators & exact target `(X, Y)` coordinates, rotation, and `TOP`/`BOTTOM` layer for mounting holes, USB/connectors, buttons, LEDs, or keep-out zones (never shift locked components without explicit approval).
- **Deliverables**: Confirm output `.STEP` path, report format, and whether to hand off directly to `solidworks-cad-workflow` / `solidworks-mcp` for 3D enclosure fitting.

### Quick Confirmation Summary (Before Any Live PCB Edit)
Before moving components or running custom scripts, summarize the exact changes in a brief bullet table (Designator → Target `X, Y`, Rotation, Layer) and wait for a quick user confirmation.

---

## Phase 2: Baseline Audit

- **Offline Project Audit**:
  1. Call `list_project_files` on the project folder to map `.PrjPcb`, `.SchDoc`, `.PcbDoc`, libraries, `.OutJob`, BOMs, DRC logs, and existing `.STEP` files.
  2. Call `inspect_project` on `.PrjPcb` to detect broken/missing document references, project parameters, and assembly variants.
  3. Call `inspect_output_reports` on BOM/DRC/Netlist files to flag DNP discrepancies, missing footprints/values, or unresolved DRC errors.
- **Live PCB Snapshot**:
  1. Call `get_active_pcb_info` to record exact board outline (`mm`), layer count, component/net/track/via/pad counts.
  2. Call `extract_pcb_components` and `extract_pcb_nets` to establish the pre-edit placement baseline.

---

## Phase 3: Hardware-Logic Execution & Verification

1. **Lock Mechanical Constraints First**:
   - Place/align connectors, mounting holes, buttons, and indicator LEDs via `move_pcb_component` using exact millimeter coordinates relative to the board origin.
2. **Modular Functional Grouping**:
   - Organize placement following real circuit flow: **Power Input / Protection → Switching / Regulation → MCU / Core Logic → High-Speed / Analog / RF → User I/O**.
   - Keep decoupling capacitors adjacent to IC supply pins, crystal oscillators close with tight ground loops, and high-power heat sources isolated from batteries or sensitive sensors.
3. **Custom Batch Automation (When Built-In Tools Aren't Enough)**:
   - Author a clean DelphiScript `.PrjScr` + `.pas` following [references/delphiscript-patterns.md](./references/delphiscript-patterns.md) (wrapped in `PCBServer.PreProcess` / `PostProcess`) and trigger via `run_delphiscript`.
4. **Mandatory Post-Edit DRC Gate**:
   - Run `run_drc_check` and inspect any generated DRC report (`inspect_output_reports`), grouping violations into:
     - **P0 Critical (Must Fix)**: Short-circuit, un-routed net, clearance/creepage violation, courtyard collision, board-edge copper violation.
     - **P1 Manufacturing (DFM)**: Acid traps, acute angles, thin solder mask slivers, silk-to-pad overlap.
     - **P2 Advisory**: Silkscreen orientation, test-point accessibility, fiducial placement.

---

## Phase 4: ECAD-MCAD Co-Design Delivery

1. Call `export_pcb_step` to generate a clean 3D `.STEP` model of the board + 3D component bodies.
2. Deliver a concise **PCB Audit / Handoff Summary** containing:
   - Board outline (`mm`), layer stack, component & net counts, and DRC pass/fail breakdown;
   - **Mechanical Alignment Table**: Origin reference, mounting hole coordinates, external connector center coordinates & height envelope;
   - Clickable file paths to exported `.STEP` and reports.
3. If the user is also designing an enclosure, seamlessly hand off the `.STEP` path and alignment table to **`solidworks-cad-workflow`** (`solidworks-mcp / open_cad_document`).
