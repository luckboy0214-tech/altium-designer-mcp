#!/usr/bin/env node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { McpStdioServer } from './lib/mcp-stdio.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveAltiumDir() {
  if (process.env.ALTIUM_DIR) return process.env.ALTIUM_DIR;
  const candidates = [
    'C:\\Program Files\\Altium\\AD25',
    'C:\\Program Files\\Altium\\AD24',
    'C:\\Program Files\\Altium\\AD23',
    'C:\\Program Files\\Altium\\AD22',
    'D:\\Program Files\\Altium\\AD25',
    'D:\\Program Files\\Altium\\AD24'
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'X2.EXE'))) return dir;
  }
  return candidates[1];
}

const ALTIUM_DIR = resolveAltiumDir();
const ALTIUM_EXE = process.env.ALTIUM_EXE || path.join(ALTIUM_DIR, 'X2.EXE');
const BRIDGE_PRJSCR = path.join(__dirname, 'bridge', 'AltiumMCPBridge.PrjScr');
const BRIDGE_MAILBOX = path.join(os.tmpdir(), 'altium-mcp-bridge');

fs.mkdirSync(BRIDGE_MAILBOX, { recursive: true });

async function getAltiumProcessInfo() {
  const ps = `
    $p = Get-Process -Name X2 -ErrorAction SilentlyContinue | Select-Object -First 1 Id, ProcessName, MainWindowTitle, StartTime, WorkingSet64
    if ($p) { $p | ConvertTo-Json -Compress } else { '{}' }
  `;
  try {
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps], { timeout: 8000 });
    const raw = stdout.trim();
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      running: Boolean(parsed.Id),
      pid: parsed.Id || null,
      windowTitle: parsed.MainWindowTitle || '',
      memoryMB: parsed.WorkingSet64 ? Math.round(parsed.WorkingSet64 / 1048576) : 0
    };
  } catch (err) {
    return { running: false, pid: null, windowTitle: '', error: err.message };
  }
}

async function runBridgeCommand(action, params = {}, timeoutMs = 25000) {
  if (!fs.existsSync(ALTIUM_EXE)) {
    throw new Error(`Altium Designer executable not found at: ${ALTIUM_EXE}. Set ALTIUM_DIR or ALTIUM_EXE environment variable.`);
  }
  const status = await getAltiumProcessInfo();
  if (!status.running) {
    throw new Error('Altium Designer (X2.EXE) is not currently running. Call launch_altium first and open a PCB/Schematic document.');
  }

  const reqFile = path.join(BRIDGE_MAILBOX, 'request.txt');
  const resFile = path.join(BRIDGE_MAILBOX, 'response.json');
  if (fs.existsSync(resFile)) fs.unlinkSync(resFile);

  const kvLines = [`action=${action}`];
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) kvLines.push(`${k}=${String(v)}`);
  }
  fs.writeFileSync(reqFile, kvLines.join('\r\n') + '\r\n', 'utf8');

  // Invoke Altium's built-in scripting runner against the running X2.EXE instance
  const scriptArg = `-RScriptingSystem:RunScript(ProjectName="${BRIDGE_PRJSCR}"|ProcName="AltiumMCPBridge.pas>ExecuteCommand")`;
  const child = spawn(ALTIUM_EXE, [scriptArg], { detached: true, stdio: 'ignore' });
  child.unref();

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(resFile)) {
      await new Promise(r => setTimeout(r, 120));
      const text = fs.readFileSync(resFile, 'utf8').trim();
      if (text) {
        try {
          return JSON.parse(text);
        } catch {
          return { ok: true, raw: text };
        }
      }
    }
    await new Promise(r => setTimeout(r, 200));
  }

  throw new Error(
    `Timed out (${timeoutMs}ms) waiting for Altium DelphiScript bridge response. ` +
    `Make sure Altium Designer is unlocked (no modal dialog blocking UI) and has an active document open.`
  );
}

function parsePrjPcb(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/);
  const sections = {};
  let current = 'Root';
  sections[current] = {};

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(';')) continue;
    const m = trimmed.match(/^\[(.+)\]$/);
    if (m) {
      current = m[1];
      if (!sections[current]) sections[current] = {};
      continue;
    }
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      sections[current][trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }
  }

  const baseDir = path.dirname(filePath);
  const documents = [];
  const parameters = [];
  const variants = [];

  for (const [sec, kv] of Object.entries(sections)) {
    if (/^Document\d+$/i.test(sec) && kv.DocumentPath) {
      const resolved = path.resolve(baseDir, kv.DocumentPath);
      documents.push({
        section: sec,
        documentPath: kv.DocumentPath,
        resolvedPath: resolved,
        exists: fs.existsSync(resolved),
        ext: path.extname(kv.DocumentPath).toLowerCase()
      });
    } else if (/^Parameter\d+$/i.test(sec)) {
      parameters.push({ name: kv.Name || sec, value: kv.Value || '' });
    } else if (/^ProjectVariant\d+$/i.test(sec)) {
      variants.push({ description: kv.Description || sec, uniqueId: kv.UniqueID || '' });
    }
  }

  return {
    projectFile: filePath,
    projectName: path.basename(filePath),
    documentCount: documents.length,
    documents,
    parameters,
    variants
  };
}

function scanAltiumFiles(dirPath, maxDepth = 4) {
  const TARGET_EXTS = new Set([
    '.prjpcb', '.schdoc', '.pcbdoc', '.schlib', '.pcblib', '.intlib',
    '.outjob', '.prjscr', '.pas', '.step', '.stp', '.drc', '.csv', '.net'
  ]);
  const results = [];
  function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'History' || e.name === '__Previews') continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        walk(full, depth + 1);
      } else {
        const ext = path.extname(e.name).toLowerCase();
        if (TARGET_EXTS.has(ext)) {
          const st = fs.statSync(full);
          results.push({ path: full, name: e.name, ext, sizeBytes: st.size, modifiedAt: st.mtime.toISOString() });
        }
      }
    }
  }
  walk(dirPath, 0);
  return results;
}

const server = new McpStdioServer({
  name: 'altium-designer-mcp',
  version: '1.0.0',
  instructions:
    'MCP Server connected to Altium Designer (AD22–AD25 / ProAD24). Use altium_status first to verify installation/running state, ' +
    'inspect_project / list_project_files / inspect_output_reports for offline project analysis, and get_active_pcb_info / ' +
    'extract_pcb_components / extract_pcb_nets / move_pcb_component / run_drc_check / export_pcb_step for live PCB automation inside Altium Designer.'
});

server.registerResource({
  uri: 'altium://status',
  name: 'Altium Designer Status',
  description: 'Installation path, running process state, and DelphiScript bridge readiness.',
  handler: async () => ({
    altiumDir: ALTIUM_DIR,
    altiumExe: ALTIUM_EXE,
    installed: fs.existsSync(ALTIUM_EXE),
    bridgeProject: BRIDGE_PRJSCR,
    bridgeReady: fs.existsSync(BRIDGE_PRJSCR),
    process: await getAltiumProcessInfo()
  })
});

server.registerTool({
  name: 'altium_status',
  description: 'Check Altium Designer installation path, X2.EXE running process state, window title, memory usage, and DelphiScript bridge readiness.',
  inputSchema: { type: 'object', properties: {} },
  handler: async () => ({
    altiumDir: ALTIUM_DIR,
    altiumExe: ALTIUM_EXE,
    exeExists: fs.existsSync(ALTIUM_EXE),
    bridgePrjScr: BRIDGE_PRJSCR,
    bridgeExists: fs.existsSync(BRIDGE_PRJSCR),
    mailboxDir: BRIDGE_MAILBOX,
    process: await getAltiumProcessInfo()
  })
});

server.registerTool({
  name: 'launch_altium',
  description: 'Launch Altium Designer (X2.EXE) and optionally open a specified .PrjPcb / .PcbDoc / .SchDoc file.',
  inputSchema: {
    type: 'object',
    properties: {
      document_path: { type: 'string', description: 'Optional absolute path to an Altium project or document to open on launch' }
    }
  },
  handler: async ({ document_path }) => {
    if (!fs.existsSync(ALTIUM_EXE)) throw new Error(`X2.EXE not found at ${ALTIUM_EXE}`);
    const args = [];
    if (document_path) {
      if (!fs.existsSync(document_path)) throw new Error(`Document not found: ${document_path}`);
      args.push(path.resolve(document_path));
    }
    const child = spawn(ALTIUM_EXE, args, { detached: true, stdio: 'ignore' });
    child.unref();
    return { ok: true, launched: ALTIUM_EXE, args, pid: child.pid };
  }
});

server.registerTool({
  name: 'open_document',
  description: 'Open an Altium Designer project or design document (.PrjPcb / .PcbDoc / .SchDoc / .OutJob / .PcbLib / .SchLib) in the running instance.',
  inputSchema: {
    type: 'object',
    required: ['file_path'],
    properties: {
      file_path: { type: 'string', description: 'Absolute path to the Altium document to open' }
    }
  },
  handler: async ({ file_path }) => {
    if (!fs.existsSync(ALTIUM_EXE)) throw new Error(`X2.EXE not found at ${ALTIUM_EXE}`);
    const resolved = path.resolve(file_path);
    if (!fs.existsSync(resolved)) throw new Error(`File not found: ${resolved}`);
    const child = spawn(ALTIUM_EXE, [resolved], { detached: true, stdio: 'ignore' });
    child.unref();
    return { ok: true, opened: resolved };
  }
});

server.registerTool({
  name: 'list_project_files',
  description: 'Recursively scan a directory for Altium design files (.PrjPcb, .SchDoc, .PcbDoc, libraries, OutJob, STEP, BOM, DRC reports). Works offline.',
  inputSchema: {
    type: 'object',
    required: ['directory'],
    properties: {
      directory: { type: 'string', description: 'Absolute root directory path to scan' },
      max_depth: { type: 'integer', description: 'Maximum recursion depth (default: 4)', default: 4 }
    }
  },
  handler: async ({ directory, max_depth = 4 }) => {
    const resolved = path.resolve(directory);
    if (!fs.existsSync(resolved)) throw new Error(`Directory not found: ${resolved}`);
    const files = scanAltiumFiles(resolved, max_depth);
    return { directory: resolved, count: files.length, files };
  }
});

server.registerTool({
  name: 'inspect_project',
  description: 'Offline parser for Altium .PrjPcb project files returning linked Schematic/PCB/OutJob documents, parameters, and variants (no Altium instance needed).',
  inputSchema: {
    type: 'object',
    required: ['prjpcb_path'],
    properties: {
      prjpcb_path: { type: 'string', description: 'Absolute path to the .PrjPcb file' }
    }
  },
  handler: async ({ prjpcb_path }) => {
    const resolved = path.resolve(prjpcb_path);
    if (!fs.existsSync(resolved)) throw new Error(`Project file not found: ${resolved}`);
    return parsePrjPcb(resolved);
  }
});

server.registerTool({
  name: 'inspect_output_reports',
  description: 'Read and inspect Altium output reports including BOM (.csv/.tsv), Pick-and-Place (.csv), DRC reports (.drc/.html/.txt), and Netlists (.net).',
  inputSchema: {
    type: 'object',
    required: ['report_path'],
    properties: {
      report_path: { type: 'string', description: 'Absolute path to the report file' },
      max_lines: { type: 'integer', description: 'Maximum lines to return (default: 120)', default: 120 }
    }
  },
  handler: async ({ report_path, max_lines = 120 }) => {
    const resolved = path.resolve(report_path);
    if (!fs.existsSync(resolved)) throw new Error(`Report file not found: ${resolved}`);
    const raw = fs.readFileSync(resolved, 'utf8');
    const lines = raw.split(/\r?\n/);
    return {
      path: resolved,
      totalLines: lines.length,
      truncated: lines.length > max_lines,
      preview: lines.slice(0, max_lines).join('\n')
    };
  }
});

server.registerTool({
  name: 'get_active_pcb_info',
  description: 'Live DelphiScript query of the active .PcbDoc in Altium Designer: board dimensions (mm), signal layer count, component/net/track/via/pad statistics.',
  inputSchema: { type: 'object', properties: {} },
  handler: async () => await runBridgeCommand('GET_PCB_INFO')
});

server.registerTool({
  name: 'extract_pcb_components',
  description: 'Live extraction of all components from the active .PcbDoc (designator, footprint, comment, X/Y mm coordinates, rotation, top/bottom layer).',
  inputSchema: { type: 'object', properties: {} },
  handler: async () => await runBridgeCommand('EXTRACT_COMPONENTS')
});

server.registerTool({
  name: 'extract_pcb_nets',
  description: 'Live extraction of all electrical net names from the active .PcbDoc.',
  inputSchema: { type: 'object', properties: {} },
  handler: async () => await runBridgeCommand('EXTRACT_NETS')
});

server.registerTool({
  name: 'move_pcb_component',
  description: 'Precisely move, rotate, or flip a component by designator in the active Altium .PcbDoc using millimeter coordinates relative to board origin.',
  inputSchema: {
    type: 'object',
    required: ['designator', 'x_mm', 'y_mm'],
    properties: {
      designator: { type: 'string', description: 'Component designator (e.g. U1, R12, C5)' },
      x_mm: { type: 'number', description: 'Target X coordinate in mm relative to board origin' },
      y_mm: { type: 'number', description: 'Target Y coordinate in mm relative to board origin' },
      rotation_deg: { type: 'number', description: 'Optional target rotation in degrees (0-360)' },
      layer: { type: 'string', enum: ['TOP', 'BOTTOM'], description: 'Optional layer placement (TOP or BOTTOM)' }
    }
  },
  handler: async ({ designator, x_mm, y_mm, rotation_deg, layer }) =>
    await runBridgeCommand('MOVE_COMPONENT', { designator, x_mm, y_mm, rotation_deg, layer })
});

server.registerTool({
  name: 'run_drc_check',
  description: 'Trigger a live Design Rule Check (DRC) on the currently active .PcbDoc in Altium Designer.',
  inputSchema: { type: 'object', properties: {} },
  handler: async () => await runBridgeCommand('RUN_DRC')
});

server.registerTool({
  name: 'export_pcb_step',
  description: 'Export the active Altium .PcbDoc as a 3D STEP model (.step) for seamless ECAD-MCAD co-design (e.g. direct import via solidworks-2025-mcp).',
  inputSchema: {
    type: 'object',
    required: ['output_path'],
    properties: {
      output_path: { type: 'string', description: 'Absolute output path for the .step file' }
    }
  },
  handler: async ({ output_path }) => await runBridgeCommand('EXPORT_STEP', { output_path: path.resolve(output_path) })
});

server.registerTool({
  name: 'run_delphiscript',
  description: 'Execute any custom Altium DelphiScript project and procedure (.PrjScr / .pas) inside the active Altium Designer session.',
  inputSchema: {
    type: 'object',
    required: ['prjscr_path', 'proc_name'],
    properties: {
      prjscr_path: { type: 'string', description: 'Absolute path to the .PrjScr script project' },
      proc_name: { type: 'string', description: 'Procedure selector in format ScriptFile.pas>MyProcedure' }
    }
  },
  handler: async ({ prjscr_path, proc_name }) => {
    if (!fs.existsSync(ALTIUM_EXE)) throw new Error(`X2.EXE not found at ${ALTIUM_EXE}`);
    const resolved = path.resolve(prjscr_path);
    if (!fs.existsSync(resolved)) throw new Error(`Script project not found: ${resolved}`);
    const scriptArg = `-RScriptingSystem:RunScript(ProjectName="${resolved}"|ProcName="${proc_name}")`;
    const child = spawn(ALTIUM_EXE, [scriptArg], { detached: true, stdio: 'ignore' });
    child.unref();
    return { ok: true, triggered: scriptArg };
  }
});

server.start();
