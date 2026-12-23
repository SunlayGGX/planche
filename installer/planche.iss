; Planche installer, compiled by scripts/package-win.mjs:  ISCC /DAppVersion=x.y.z installer\planche.iss
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#define AppName "Planche"
#define AppURL "https://github.com/SunlayGGX/planche"
#define AppExe "Planche.exe"
#define ProgId "Planche.Design"

[Setup]
AppId={{7E3C5B1A-2D94-4F6E-8A07-51C9D0E4B3F8}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher=SunlayGGX
AppPublisherURL={#AppURL}
AppSupportURL={#AppURL}/issues
AppUpdatesURL={#AppURL}/releases
AppComments=Free design studio for moodboards, posts, posters, slides and videos
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
AllowNoIcons=yes
LicenseFile=..\LICENSE
OutputDir=..\release
; No version in the name: releases/latest/download/Planche-setup.exe always gives the newest one.
OutputBaseFilename=Planche-setup
SetupIconFile=..\release\art\icon.ico
UninstallDisplayIcon={app}\{#AppExe}
UninstallDisplayName={#AppName}
VersionInfoVersion={#AppVersion}.0
VersionInfoProductName={#AppName}
VersionInfoDescription={#AppName} Setup
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
WizardImageFile=..\release\art\wizard.bmp
WizardSmallImageFile=..\release\art\wizard-small.bmp
; "Install for all users" or "only for me": asked first. Updates keep the earlier answer.
PrivilegesRequired=admin
PrivilegesRequiredOverridesAllowed=dialog commandline
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
ChangesAssociations=yes
; Electron does not answer the Restart Manager; PrepareToInstall closes the app instead.
CloseApplications=no
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "french"; MessagesFile: "compiler:Languages\French.isl"

[CustomMessages]
english.FileType=Planche design
english.StillOpen=Planche is still open. Close it, then try again.
english.RemoveData=Also delete every design, picture and setting kept by Planche on this account?%n%nThis cannot be undone.
french.FileType=Création Planche
french.StillOpen=Planche est encore ouvert. Fermez-le, puis réessayez.
french.RemoveData=Supprimer aussi toutes les créations, images et réglages que Planche conserve sur ce compte ?%n%nCette action est définitive.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; Files of an earlier version that this one no longer has.
Type: filesandordirs; Name: "{app}\resources"
Type: filesandordirs; Name: "{app}\locales"

[Files]
Source: "..\release\Planche-win32-x64\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\LICENSE"; DestDir: "{app}"; DestName: "Planche-license.txt"; Flags: ignoreversion
Source: "..\public\licenses.txt"; DestDir: "{app}"; DestName: "Third-party-licenses.txt"; Flags: ignoreversion

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExe}"
Name: "{group}\{cm:UninstallProgram,{#AppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Registry]
Root: HKA; Subkey: "Software\Classes\.planche"; ValueType: string; ValueName: ""; ValueData: "{#ProgId}"; Flags: uninsdeletevalue uninsdeletekeyifempty
Root: HKA; Subkey: "Software\Classes\.planche\OpenWithProgids"; ValueType: string; ValueName: "{#ProgId}"; ValueData: ""; Flags: uninsdeletevalue uninsdeletekeyifempty
Root: HKA; Subkey: "Software\Classes\{#ProgId}"; ValueType: string; ValueName: ""; ValueData: "{cm:FileType}"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\{#ProgId}\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\{#AppExe},0"
Root: HKA; Subkey: "Software\Classes\{#ProgId}\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#AppExe}"" ""%1"""

[Run]
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent runasoriginaluser
; Started by the updater in the app: come back.
Filename: "{app}\{#AppExe}"; Flags: nowait runasoriginaluser; Check: Relaunch

[Code]
function Relaunch: Boolean;
var
  I: Integer;
begin
  Result := False;
  for I := 1 to ParamCount do
    if CompareText(ParamStr(I), '/RELAUNCH') = 0 then Result := True;
end;

function Running: Boolean;
var
  Code: Integer;
begin
  Result := Exec(ExpandConstant('{cmd}'), '/C tasklist /FI "IMAGENAME eq {#AppExe}" /NH | find /I "{#AppExe}"', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
end;

// Asks the window to close, which saves the open design first, and waits for it.
function AppClosed: Boolean;
var
  Code, I: Integer;
begin
  Result := not Running;
  if Result then Exit;
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM {#AppExe}', '', SW_HIDE, ewWaitUntilTerminated, Code);
  for I := 1 to 60 do begin
    Sleep(300);
    Result := not Running;
    if Result then Exit;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if not AppClosed then Result := CustomMessage('StillOpen');
end;

// The designs live in the profile of the user. They stay unless the user says otherwise.
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usAppMutexCheck) and not AppClosed then begin
    if not UninstallSilent then MsgBox(CustomMessage('StillOpen'), mbError, MB_OK);
    Abort;
  end;
  if (CurUninstallStep = usPostUninstall) and not UninstallSilent and DirExists(ExpandConstant('{userappdata}\Planche')) then
    if MsgBox(CustomMessage('RemoveData'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      DelTree(ExpandConstant('{userappdata}\Planche'), True, True, True);
end;
