# Altium Designer DelphiScript Safe Automation Patterns

Read this reference when writing custom `.PrjScr` + `.pas` scripts executed via `altium-designer-mcp / run_delphiscript`.

---

## 1. Script Project Wrapper (`.PrjScr`)

Altium's CLI `-RScriptingSystem:RunScript(ProjectName="<path>.PrjScr"|ProcName="<File>.pas><Proc>")` requires a `.PrjScr` manifest referencing the `.pas` source file:

```ini
[Design]
Version=1.0

[Document1]
DocumentPath=MyCustomScript.pas
```

---

## 2. Mandatory Transaction Guards (`PreProcess` / `PostProcess`)

Whenever modifying any PCB primitive (moving components, rotating, flipping layers, adding tracks/vias), always wrap edits in `PCBServer.PreProcess` / `PCBServer.PostProcess` and notify the undo stack so Altium never crashes or corrupts graphics state:

```pascal
procedure SafeModifyBoard;
var
    Board : IPCB_Board;
    Comp  : IPCB_Component;
begin
    Board := PCBServer.GetCurrentPCBBoard;
    if Board = nil then Exit;

    PCBServer.PreProcess;
    try
        Comp := Board.GetPcbComponentByRefDes('U1');
        if Comp <> nil then
        begin
            PCBServer.SendMessageToRobots(Comp.I_ObjectAddress, c_Broadcast, PCBM_BeginModify, c_NoEventData);
            Comp.X := Board.XOrigin + MMsToCoord(25.0);
            Comp.Y := Board.YOrigin + MMsToCoord(15.0);
            Comp.Rotation := 90.0;
            PCBServer.SendMessageToRobots(Comp.I_ObjectAddress, c_Broadcast, PCBM_EndModify, c_NoEventData);
        end;
    finally
        PCBServer.PostProcess;
    end;

    Board.ViewManager_FullUpdate;
    Client.SendMessage('PCB:Zoom', 'Action=Redraw', 255, Client.CurrentView);
end;
```

---

## 3. Coordinate & Layer Conventions

- Always reference board origin (`Board.XOrigin`, `Board.YOrigin`):
  - Read: `x_mm := CoordToMMs(Comp.X - Board.XOrigin);`
  - Write: `Comp.X := Board.XOrigin + MMsToCoord(x_mm);`
- Always clean up iterators with `Board.BoardIterator_Destroy(Iter);` inside `try ... finally` to avoid Altium memory leaks.
- Common layers: `eTopLayer`, `eBottomLayer`, `eTopOverlay`, `eMechanical1`, `eKeepOutLayer`.

---

## 4. Safe File-Based Result Output

Because Altium's `-RScriptingSystem:RunScript` runs asynchronously without stdout, write structured UTF-8 JSON results to `%TEMP%\altium-mcp-bridge\custom_output.json` via `TStringList.SaveToFile` and read the output file from the agent side to verify completion.
