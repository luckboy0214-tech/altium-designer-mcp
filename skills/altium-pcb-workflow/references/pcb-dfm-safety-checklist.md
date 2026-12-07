# PCB DFM, Safety & Layout Engineering Checklist

Read this reference during **Phase 1 (Round 2)** and **Phase 3** to apply realistic board-fab limits, safety spacing, and layout partitioning across any Altium Designer project.

---

## 1. Standard Fab DFM Rules (JLCPCB / HQPCB Baseline)

| Feature | Economical Standard (Safe Default) | Advanced Capability | Notes |
|---|---|---|---|
| **Min Trace Width / Spacing** | `6 / 6 mil` (2L) · `5 / 5 mil` (4L) | `3.5 / 3.5 mil` (4L+) | Keep power rails wider per IPC-2152 current rating. |
| **Min Via Drill / Pad Diameter** | `0.30 / 0.60 mm` (2L) · `0.20 / 0.45 mm` (4L) | `0.15 / 0.35 mm` | Avoid via-in-pad unless plugged & capped (POFV). |
| **Copper-to-Board-Edge Clearance** | `≥ 0.30 mm` (routed) · `≥ 0.50 mm` (V-cut) | `0.25 mm` | Prevents exposed copper burrs & ESD edge entry. |
| **Pad-to-Pad Solder Mask Bridge** | `≥ 0.10 mm` (`≥ 4 mil`) | `0.08 mm` | Essential for QFN / Type-C fine-pitch IC pins to prevent solder bridging. |
| **Silkscreen Line Width / Height** | Width `≥ 0.15 mm` (`6 mil`), Height `≥ 1.0 mm` (`40 mil`) | — | Never allow silkscreen over exposed pads (`≥ 0.15 mm` clearance). |
| **Component-to-Edge Clearance** | `≥ 1.5 – 2.0 mm` (SMT) · `≥ 3.0 mm` (V-cut rails) | — | Prevents MLCC ceramic capacitor cracking during depaneling. |

---

## 2. Electrical Safety Clearance & Creepage (GB 4943.1 / IEC 62368-1 Quick Guide)

| Working Voltage / Domain | Minimum Clearance (Air) | Minimum Creepage (PCB Surface, CTI ≥ 175) | Layout Measure |
|---|---|---|---|
| **Low-Voltage DC (≤ 30V, USB / Li-Ion)** | `≥ 0.2 – 0.5 mm` | `≥ 0.5 mm` | Keep battery `B+ / B-` pads and high-current paths well separated from metal shields/screws (`≥ 1.5 – 2.0 mm`). |
| **48V – 60V DC (PoE / Motor / Telecom)** | `≥ 0.8 mm` | `≥ 1.2 mm` | Add isolated copper pour boundaries around mounting holes. |
| **230V AC Mains (Basic Insulation)** | `≥ 2.0 mm` | `≥ 2.5 – 3.2 mm` | Route L/N with fuse before bulk cap; maintain strict clearance. |
| **230V AC Primary-to-Secondary (Reinforced)** | `≥ 4.0 – 5.0 mm` | `≥ 6.4 – 8.0 mm` | Add milled **isolation slots (`≥ 1.0 – 1.5 mm` wide)** under optocouplers/transformers where creepage is tight. |

---

## 3. Universal Modular PCB Placement Principles

1. **Mechanical First**: Lock mounting holes, board outline, USB/DC/RJ45 connectors, switches, LEDs, and antenna keep-outs before placing any ICs.
2. **Power & Thermal Hygiene**:
   - Keep switching loops (`VIN cap → High/Low MOSFET / Buck-Boost IC → Inductor → VOUT cap`) compact and single-sided to minimize EMI;
   - Place thermal via arrays (`Ø0.3 mm` pitch `1.0 mm`) under exposed thermal pads (QFN/DFN/MOSFET);
   - Keep high-heat components away from Li-Ion batteries, electrolytic caps, and NTC/temperature sensors (unless intentionally monitoring IC temperature).
3. **Signal & Ground Integrity**:
   - Decoupling capacitors (`100nF` / `1uF`) placed as close as possible to MCU/IC VDD pins, via directly to solid GND plane;
   - Crystal oscillators placed within `3–5 mm` of MCU pins with guard GND ring and zero traces routed underneath;
   - High-speed differential pairs (`USB D+/D-`, `CC`, `MIPI`, `Ethernet`) length-matched and referenced to an unbroken ground plane.
4. **DFM Assembly Readiness**:
   - Place `2–3` global fiducial marks (`Ø1.0 mm` copper / `Ø2.0 mm` mask opening) asymmetrically near board corners;
   - Keep tall/heavy components on the `TOP` side whenever possible to avoid double-sided reflow drop issues.

---

## 4. DRC Triage Priority Matrix

| Severity | Violation Category | Action |
|---|---|---|
| **P0 Blocker** | Short-Circuit, Un-Routed Net, Clearance Constraint, Hole-to-Copper, Height/3D Body Collision | Must fix to **0 violations** before tape-out or STEP export. |
| **P1 High** | Minimum Solder Mask Sliver, Silk-to-Solder-Mask Overlap, Acute Angle, Missing Footprint/3D Body | Fix prior to Gerber/BOM release to avoid fab hold. |
| **P2 Review** | Silk-to-Silk overlap, Unconnected single-pin test net, Component Courtyard tightness | Review case-by-case with assembly house. |
