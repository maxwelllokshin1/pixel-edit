; Installs Pixel Edit for the current user, with no administrator rights needed. "/S" installs silently.
Unicode true
!include MUI2.nsh
!include LogicLib.nsh
!include WordFunc.nsh
!include FileFunc.nsh

Name "Pixel Edit"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\PixelEdit"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Pixel Edit"
VIAddVersionKey FileDescription "Pixel Edit Setup"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey ProductVersion "${VERSION}"
VIAddVersionKey LegalCopyright "maxwelllokshin1"

!define MUI_ICON "${FILES}/pixel-edit.ico"
!define MUI_UNICON "${FILES}/pixel-edit.ico"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Open Pixel Edit"
!define MUI_FINISHPAGE_RUN_FUNCTION OpenApp
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!define LINK "$SMPROGRAMS\Pixel Edit.lnk"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PixelEdit"
!define PATHS "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths"

Function OpenApp
  ExecShell "open" "${LINK}"
FunctionEnd

; Leaves the first installed browser that can show an app window in $0, or "" if there is none.
!macro TryBrowser ROOT EXE
  ${If} $0 == ""
    ReadRegStr $0 ${ROOT} "${PATHS}\${EXE}" ""
    ${IfNot} ${FileExists} "$0"
      StrCpy $0 ""
    ${EndIf}
  ${EndIf}
!macroend

Section "Pixel Edit"
  SetOutPath "$INSTDIR"
  File "${FILES}/pixel-edit.html"
  File "${FILES}/pixel-edit.ico"
  WriteUninstaller "$INSTDIR\uninstall.exe"

  StrCpy $0 ""
  !insertmacro TryBrowser HKLM "msedge.exe"
  !insertmacro TryBrowser HKCU "msedge.exe"
  !insertmacro TryBrowser HKLM "chrome.exe"
  !insertmacro TryBrowser HKCU "chrome.exe"

  ${If} $0 == ""
    CreateShortcut "${LINK}" "$INSTDIR\pixel-edit.html" "" "$INSTDIR\pixel-edit.ico"
  ${Else}
    ${WordReplace} "$INSTDIR\pixel-edit.html" "%" "%25" "+" $1
    ${WordReplace} "$1" "#" "%23" "+" $1
    ${WordReplace} "$1" " " "%20" "+" $1
    ${WordReplace} "$1" "\" "/" "+" $1
    CreateShortcut "${LINK}" "$0" '--app="file:///$1" --window-size=1280,860' "$INSTDIR\pixel-edit.ico"
  ${EndIf}

  WriteRegStr HKCU "${KEY}" "DisplayName" "Pixel Edit"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "Publisher" "maxwelllokshin1"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\pixel-edit.ico"
  WriteRegStr HKCU "${KEY}" "URLInfoAbout" "https://github.com/maxwelllokshin1/pixel-edit"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $2 $3 $4
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" $2
SectionEnd

Section "Uninstall"
  Delete "${LINK}"
  Delete "$INSTDIR\pixel-edit.html"
  Delete "$INSTDIR\pixel-edit.ico"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
