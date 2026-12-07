{..............................................................................}
{ Altium Designer 24 MCP DelphiScript Automation Bridge                        }
{ Communicates via %TEMP%\altium-mcp-bridge\request.txt -> response.json       }
{..............................................................................}

const
    BRIDGE_SUBDIR = 'altium-mcp-bridge';

function JsonEscape(const S : String) : String;
var
    I : Integer;
    C : Char;
begin
    Result := '';
    for I := 1 to Length(S) do
    begin
        C := S[I];
        if C = '\' then Result := Result + '\\'
        else if C = '"' then Result := Result + '\"'
        else if C = #13 then Result := Result + '\r'
        else if C = #10 then Result := Result + '\n'
        else if C = #9  then Result := Result + '\t'
        else Result := Result + C;
    end;
end;

function GetBridgeDir : String;
var
    TempDir : String;
begin
    TempDir := GetEnvironmentVariable('TEMP');
    if TempDir = '' then TempDir := 'C:\Windows\Temp';
    Result := IncludeTrailingPathDelimiter(TempDir) + BRIDGE_SUBDIR + '\';
    ForceDirectories(Result);
end;

procedure WriteResponse(const JsonText : String);
var
    SL : TStringList;
begin
    SL := TStringList.Create;
    try
        SL.Text := JsonText;
        SL.SaveToFile(GetBridgeDir + 'response.json');
    finally
        SL.Free;
    end;
end;

function ReadKV(SL : TStringList; const Key, DefaultVal : String) : String;
var
    V : String;
begin
    V := SL.Values[Key];
    if V = '' then Result := DefaultVal else Result := V;
end;

procedure CmdGetActivePcbInfo;
var
    Board : IPCB_Board;
    Iter  : IPCB_BoardIterator;
    CompCount, NetCount, TrackCount, ViaCount, PadCount : Integer;
    BBox  : TCoordRect;
    Wmm, Hmm : Double;
    Json  : String;
begin
    Board := PCBServer.GetCurrentPCBBoard;
    if Board = nil then
    begin
        WriteResponse('{"ok":false,"error":"No active PCB document open in Altium Designer."}');
        Exit;
    end;

    CompCount := 0; NetCount := 0; TrackCount := 0; ViaCount := 0; PadCount := 0;

    Iter := Board.BoardIterator_Create;
    Iter.AddFilter_ObjectSet(MkSet(eComponentObject));
    Iter.AddFilter_LayerSet(AllLayers);
    while Iter.NextPCBObject <> nil do Inc(CompCount);
    Board.BoardIterator_Destroy(Iter);

    Iter := Board.BoardIterator_Create;
    Iter.AddFilter_ObjectSet(MkSet(eNetObject));
    while Iter.NextPCBObject <> nil do Inc(NetCount);
    Board.BoardIterator_Destroy(Iter);

    Iter := Board.BoardIterator_Create;
    Iter.AddFilter_ObjectSet(MkSet(eTrackObject));
    Iter.AddFilter_LayerSet(AllLayers);
    while Iter.NextPCBObject <> nil do Inc(TrackCount);
    Board.BoardIterator_Destroy(Iter);

    Iter := Board.BoardIterator_Create;
    Iter.AddFilter_ObjectSet(MkSet(eViaObject));
    Iter.AddFilter_LayerSet(AllLayers);
    while Iter.NextPCBObject <> nil do Inc(ViaCount);
    Board.BoardIterator_Destroy(Iter);

    Iter := Board.BoardIterator_Create;
    Iter.AddFilter_ObjectSet(MkSet(ePadObject));
    Iter.AddFilter_LayerSet(AllLayers);
    while Iter.NextPCBObject <> nil do Inc(PadCount);
    Board.BoardIterator_Destroy(Iter);

    BBox := Board.BoardOutline.BoundingRectangle;
    Wmm := CoordToMMs(BBox.Right - BBox.Left);
    Hmm := CoordToMMs(BBox.Top - BBox.Bottom);

    Json := '{' +
        '"ok":true,' +
        '"fileName":"' + JsonEscape(Board.FileName) + '",' +
        '"width_mm":' + FloatToStr(Wmm) + ',' +
        '"height_mm":' + FloatToStr(Hmm) + ',' +
        '"signalLayerCount":' + IntToStr(Board.LayerStack.SignalLayerCount) + ',' +
        '"componentCount":' + IntToStr(CompCount) + ',' +
        '"netCount":' + IntToStr(NetCount) + ',' +
        '"trackCount":' + IntToStr(TrackCount) + ',' +
        '"viaCount":' + IntToStr(ViaCount) + ',' +
        '"padCount":' + IntToStr(PadCount) +
    '}';
    WriteResponse(Json);
end;

procedure CmdExtractComponents;
var
    Board : IPCB_Board;
    Iter  : IPCB_BoardIterator;
    Comp  : IPCB_Component;
    SL    : TStringList;
    Xmm, Ymm : Double;
    Row   : String;
    First : Boolean;
begin
    Board := PCBServer.GetCurrentPCBBoard;
    if Board = nil then
    begin
        WriteResponse('{"ok":false,"error":"No active PCB document open in Altium Designer."}');
        Exit;
    end;

    SL := TStringList.Create;
    try
        SL.Add('{"ok":true,"fileName":"' + JsonEscape(Board.FileName) + '","components":[');
        First := True;
        Iter := Board.BoardIterator_Create;
        Iter.AddFilter_ObjectSet(MkSet(eComponentObject));
        Iter.AddFilter_LayerSet(AllLayers);
        Comp := Iter.FirstPCBObject;
        while Comp <> nil do
        begin
            Xmm := CoordToMMs(Comp.x - Board.XOrigin);
            Ymm := CoordToMMs(Comp.y - Board.YOrigin);
            Row := '{"designator":"' + JsonEscape(Comp.Name.Text) + '",' +
                   '"footprint":"' + JsonEscape(Comp.Pattern) + '",' +
                   '"comment":"' + JsonEscape(Comp.Comment.Text) + '",' +
                   '"x_mm":' + FloatToStr(Xmm) + ',' +
                   '"y_mm":' + FloatToStr(Ymm) + ',' +
                   '"rotation_deg":' + FloatToStr(Comp.Rotation) + ',' +
                   '"layer":"' + JsonEscape(Layer2String(Comp.Layer)) + '"}';
            if not First then Row := ',' + Row;
            SL.Add(Row);
            First := False;
            Comp := Iter.NextPCBObject;
        end;
        Board.BoardIterator_Destroy(Iter);
        SL.Add(']}');
        SL.SaveToFile(GetBridgeDir + 'response.json');
    finally
        SL.Free;
    end;
end;

procedure CmdExtractNets;
var
    Board : IPCB_Board;
    Iter  : IPCB_BoardIterator;
    Net   : IPCB_Net;
    SL    : TStringList;
    First : Boolean;
    Row   : String;
begin
    Board := PCBServer.GetCurrentPCBBoard;
    if Board = nil then
    begin
        WriteResponse('{"ok":false,"error":"No active PCB document open in Altium Designer."}');
        Exit;
    end;

    SL := TStringList.Create;
    try
        SL.Add('{"ok":true,"fileName":"' + JsonEscape(Board.FileName) + '","nets":[');
        First := True;
        Iter := Board.BoardIterator_Create;
        Iter.AddFilter_ObjectSet(MkSet(eNetObject));
        Net := Iter.FirstPCBObject;
        while Net <> nil do
        begin
            Row := '{"name":"' + JsonEscape(Net.Name) + '"}';
            if not First then Row := ',' + Row;
            SL.Add(Row);
            First := False;
            Net := Iter.NextPCBObject;
        end;
        Board.BoardIterator_Destroy(Iter);
        SL.Add(']}');
        SL.SaveToFile(GetBridgeDir + 'response.json');
    finally
        SL.Free;
    end;
end;

procedure CmdMoveComponent(SL : TStringList);
var
    Board : IPCB_Board;
    Iter  : IPCB_BoardIterator;
    Comp  : IPCB_Component;
    TargetDesig, LayerStr : String;
    Xmm, Ymm, RotDeg : Double;
    Found : Boolean;
begin
    Board := PCBServer.GetCurrentPCBBoard;
    if Board = nil then
    begin
        WriteResponse('{"ok":false,"error":"No active PCB document open in Altium Designer."}');
        Exit;
    end;

    TargetDesig := ReadKV(SL, 'designator', '');
    Xmm := StrToFloat(ReadKV(SL, 'x_mm', '0'));
    Ymm := StrToFloat(ReadKV(SL, 'y_mm', '0'));
    RotDeg := StrToFloat(ReadKV(SL, 'rotation_deg', '-9999'));
    LayerStr := ReadKV(SL, 'layer', '');

    Found := False;
    Iter := Board.BoardIterator_Create;
    Iter.AddFilter_ObjectSet(MkSet(eComponentObject));
    Iter.AddFilter_LayerSet(AllLayers);
    Comp := Iter.FirstPCBObject;
    while Comp <> nil do
    begin
        if UpperCase(Comp.Name.Text) = UpperCase(TargetDesig) then
        begin
            PCBServer.PreProcess;
            PCBServer.SendMessageToRobots(Comp.I_ObjectAddress, c_Broadcast, PCBM_BeginModify, c_NoEventData);
            Comp.x := Board.XOrigin + MMsToCoord(Xmm);
            Comp.y := Board.YOrigin + MMsToCoord(Ymm);
            if RotDeg > -3600 then Comp.Rotation := RotDeg;
            if UpperCase(LayerStr) = 'TOP' then Comp.Layer := eTopLayer
            else if UpperCase(LayerStr) = 'BOTTOM' then Comp.Layer := eBottomLayer;
            PCBServer.SendMessageToRobots(Comp.I_ObjectAddress, c_Broadcast, PCBM_EndModify, c_NoEventData);
            PCBServer.PostProcess;
            Board.ViewManager_FullUpdate;
            Found := True;
            Break;
        end;
        Comp := Iter.NextPCBObject;
    end;
    Board.BoardIterator_Destroy(Iter);

    if Found then
        WriteResponse('{"ok":true,"designator":"' + JsonEscape(TargetDesig) + '","x_mm":' + FloatToStr(Xmm) + ',"y_mm":' + FloatToStr(Ymm) + '}')
    else
        WriteResponse('{"ok":false,"error":"Component not found: ' + JsonEscape(TargetDesig) + '"}');
end;

procedure CmdRunDRC;
begin
    ResetParameters;
    RunProcess('PCB:RunDesignRuleCheck');
    WriteResponse('{"ok":true,"message":"Triggered PCB:RunDesignRuleCheck in Altium Designer."}');
end;

procedure CmdExportStep(SL : TStringList);
var
    OutPath : String;
begin
    OutPath := ReadKV(SL, 'output_path', '');
    ResetParameters;
    AddStringParameter('Format', 'STEP');
    if OutPath <> '' then AddStringParameter('FileName', OutPath);
    RunProcess('PCB:Export');
    WriteResponse('{"ok":true,"message":"Triggered STEP export","output_path":"' + JsonEscape(OutPath) + '"}');
end;

procedure ExecuteCommand;
var
    ReqPath, Action : String;
    SL : TStringList;
begin
    ReqPath := GetBridgeDir + 'request.txt';
    if not FileExists(ReqPath) then
    begin
        WriteResponse('{"ok":false,"error":"Bridge request.txt not found."}');
        Exit;
    end;

    SL := TStringList.Create;
    try
        SL.LoadFromFile(ReqPath);
        Action := UpperCase(ReadKV(SL, 'action', ''));
        if Action = 'GET_PCB_INFO' then CmdGetActivePcbInfo
        else if Action = 'EXTRACT_COMPONENTS' then CmdExtractComponents
        else if Action = 'EXTRACT_NETS' then CmdExtractNets
        else if Action = 'MOVE_COMPONENT' then CmdMoveComponent(SL)
        else if Action = 'RUN_DRC' then CmdRunDRC
        else if Action = 'EXPORT_STEP' then CmdExportStep(SL)
        else WriteResponse('{"ok":false,"error":"Unknown bridge action: ' + JsonEscape(Action) + '"}');
    finally
        SL.Free;
    end;
end;
