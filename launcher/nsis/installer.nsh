; PlayBound NSIS hooks: refresh branded shortcuts. Optional network/controller
; components are explained and installed from the launcher's first-run setup.

; Match the launcher's dark surface and sky-blue accent during the native
; copy/install step, before the branded first-run experience can open.
; These definitions must precede electron-builder's MUI page declarations.
!define MUI_BGCOLOR "0B141D"
!define MUI_TEXTCOLOR "F4F8FB"
!define MUI_INSTFILESPAGE_COLORS "38BDF8 0B141D"
!define MUI_INSTFILESPAGE_PROGRESSBAR "colored"

; MUI explicitly disables visual styles for finish-page checkboxes in this
; mode, allowing the requested foreground to work on light Windows themes.
!define MUI_FORCECLASSICCONTROLS
!ifndef BUILD_UNINSTALLER
!define PB_SETUP_ROOT "${__FILEDIR__}"
!ifdef PB_PREVIEW
  !addplugindir /x86-unicode "${PB_SETUP_ROOT}\bin\preview"
!else
  !addplugindir /x86-unicode "${PB_SETUP_ROOT}\bin"
!endif
!define MUI_CUSTOMFUNCTION_GUIINIT pbStyleWindow
!endif
!define MUI_FONT "Segoe UI"
!define MUI_WELCOMEPAGE_TITLE "Welcome to PlayBound"
!define MUI_WELCOMEPAGE_TEXT "Install PlayBound to bring your games, friends, and parties together on this PC."
!define MUI_FINISHPAGE_TITLE "PlayBound is ready"
!define MUI_FINISHPAGE_TEXT "Open your library to find installed games or start a party with friends."
!macro customWelcomePage
  !define MUI_PAGE_CUSTOMFUNCTION_PRE pbBeforeWelcome
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW pbStyleWelcome
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE pbLeaveWelcome
  !insertmacro MUI_PAGE_WELCOME
!macroend

!ifndef BUILD_UNINSTALLER
; The mode page runs after initMultiUser has read both registry scopes.
; Preserve explicit installer/updater flags and electron-builder's elevation
; path. A fresh installation still offers the two supported scopes.
!macro customInstallMode
  ${IfNot} ${isForAllUsers}
  ${AndIfNot} ${isForCurrentUser}
    ${If} $hasPerMachineInstallation == "1"
    ${AndIf} $hasPerUserInstallation != "1"
      StrCpy $isForceMachineInstall "1"
    ${ElseIf} $hasPerUserInstallation == "1"
    ${AndIf} $hasPerMachineInstallation != "1"
      StrCpy $isForceCurrentInstall "1"
    ${ElseIf} $hasPerUserInstallation == "1"
    ${AndIf} ${isUpdated}
      ${If} $INSTDIR == $perMachineInstallationFolder
        StrCpy $isForceMachineInstall "1"
      ${Else}
        StrCpy $isForceCurrentInstall "1"
      ${EndIf}
    ${EndIf}
  ${EndIf}
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW pbStyleModePage
!macroend

!macro customPageAfterChangeDir
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW pbStyleProgressPage
!macroend

; Mirror electron-builder's assisted finish action. Keep launch-as-user and
; --updated intact when the all-users installer has elevated.
!macro customFinishPage
  !ifndef HIDE_RUN_AFTER_FINISH
    Function StartApp
      !ifndef PB_PREVIEW
      ${if} ${isUpdated}
        StrCpy $1 "--updated"
      ${else}
        StrCpy $1 ""
      ${endif}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
      !endif
    FunctionEnd
    !define MUI_FINISHPAGE_RUN
    !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !endif
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW pbStyleFinish
  !insertmacro MUI_PAGE_FINISH
!macroend

Var pbStreamOption
Var pbStreamChoice
Var pbStreamNote

!macro pbPage stage dialog first second
  PBSetup::Skin /NOUNLOAD "${stage}" "${dialog}" "${first}" "${second}" "Version ${VERSION}    ·    Windows" "$PLUGINSDIR\setup-horizon.png" "$pbStreamNote"
!macroend

!macro customHeader
Function pbStyleWindow
  InitPluginsDir
  File /oname=$PLUGINSDIR\setup-horizon.png "${PB_SETUP_ROOT}\..\assets\setup-horizon.png"
  SetCtlColors $HWNDPARENT "F4F8FB" "0B141D"
  SetCtlColors $mui.Branding.Background "F4F8FB" "0B141D"
  SetCtlColors $mui.Branding.Text "A9B8C6" "0B141D"
  ; Use the system caption where dark captions are unavailable.
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)'
  Push $0
  GetDlgItem $0 $HWNDPARENT 1
  System::Call 'uxtheme::SetWindowTheme(p r0, w "DarkMode_Explorer", p 0)'
  GetDlgItem $0 $HWNDPARENT 2
  System::Call 'uxtheme::SetWindowTheme(p r0, w "DarkMode_Explorer", p 0)'
  GetDlgItem $0 $HWNDPARENT 3
  System::Call 'uxtheme::SetWindowTheme(p r0, w "DarkMode_Explorer", p 0)'
  Pop $0
FunctionEnd

Function pbBeforeWelcome
  ${If} ${isUpdated}
  ${OrIf} ${UAC_IsInnerInstance}
    Abort
  ${EndIf}
FunctionEnd

Function pbStyleWelcome
  StrCpy $pbStreamOption 0
  ${If} $hasPerMachineInstallation != "1"
  ${AndIf} $hasPerUserInstallation != "1"
    ${If} $pbStreamChoice == ""
      StrCpy $pbStreamChoice ${BST_CHECKED}
    ${EndIf}
    ; The unskinned control also works with Windows high contrast enabled.
    ${NSD_CreateCheckbox} 120u 87u 190u 55u "Include Remote Play (Rubylight service, display and controller drivers, and Nightjar). Downloads up to 130 MB. Requires administrator approval."
    Pop $pbStreamOption
    SetCtlColors $pbStreamOption "F4F8FB" "0B141D"
    ${NSD_SetState} $pbStreamOption $pbStreamChoice
  ${EndIf}
  !insertmacro pbPage 0 $mui.WelcomePage $pbStreamOption 0
FunctionEnd

Function pbLeaveWelcome
  ${If} $pbStreamOption != 0
    ${NSD_GetState} $pbStreamOption $pbStreamChoice
  ${Else}
    StrCpy $pbStreamChoice 0
  ${EndIf}
FunctionEnd

Function pbInstallStreaming
!ifdef PB_PREVIEW
  StrCpy $R9 0
!else
  ; Run in the original Windows account even when Setup elevated for all users.
  ; Only the vendor service installer requests administrator privileges.
  StrCpy $R9 3
  ClearErrors
  ExecWait '"$R8" --playbound-install-streaming' $R9
  IfErrors 0 +2
    StrCpy $R9 3
!endif
FunctionEnd

Function pbStyleFinish
  ${If} $pbStreamNote != ""
    SendMessage $mui.FinishPage.Text ${WM_SETTEXT} 0 "STR:$pbStreamNote"
  ${EndIf}
  ${If} ${RebootFlag}
    !insertmacro pbPage 3 $mui.FinishPage $mui.FinishPage.RebootNow $mui.FinishPage.RebootLater
  ${Else}
    !ifdef HIDE_RUN_AFTER_FINISH
      !insertmacro pbPage 3 $mui.FinishPage 0 0
    !else
      !insertmacro pbPage 3 $mui.FinishPage $mui.FinishPage.Run 0
    !endif
  ${EndIf}
FunctionEnd

Function pbStyleModePage
  SetCtlColors $MultiUser.InstallModePage "F4F8FB" "0B141D"
  SetCtlColors $MultiUser.InstallModePage.Text "F4F8FB" "0B141D"
  SetCtlColors $RadioButtonLabel1 "A9B8C6" "0B141D"
  System::Call 'uxtheme::SetWindowTheme(p $MultiUser.InstallModePage.AllUsers, w " ", w " ")'
  System::Call 'uxtheme::SetWindowTheme(p $MultiUser.InstallModePage.CurrentUser, w " ", w " ")'
  SetCtlColors $MultiUser.InstallModePage.AllUsers "F4F8FB" "0B141D"
  SetCtlColors $MultiUser.InstallModePage.CurrentUser "F4F8FB" "0B141D"
  !insertmacro pbPage 1 $MultiUser.InstallModePage $MultiUser.InstallModePage.CurrentUser $MultiUser.InstallModePage.AllUsers
FunctionEnd

Function pbStyleProgressPage
  SetCtlColors $mui.InstFilesPage "F4F8FB" "0B141D"
  SetCtlColors $mui.InstFilesPage.Text "F4F8FB" "0B141D"
  System::Call 'uxtheme::SetWindowTheme(p $mui.InstFilesPage.ProgressBar, w " ", w " ")'
  ; PBM_SETBARCOLOR and PBM_SETBKCOLOR use Windows BGR color order.
  SendMessage $mui.InstFilesPage.ProgressBar 0x409 0 0xF8BD38
  SendMessage $mui.InstFilesPage.ProgressBar 0x2001 0 0x38281B
  System::Call 'uxtheme::SetWindowTheme(p $mui.InstFilesPage.ShowLogButton, w "DarkMode_Explorer", p 0)'
  !insertmacro pbPage 2 $mui.InstFilesPage 0 0
FunctionEnd
!macroend
!endif

!ifdef BUILD_UNINSTALLER
; Mark only this installation while NSIS asks PlayBound to quit. Otherwise
; electron-updater can start a pending installation during Windows removal.
; The OS closes the handle and deletes the marker even on Cancel or a crash.
; Defining customCheckAppRunning opts out of these two builder declarations.
!include "getProcessInfo.nsh"
Var pid
Var pbRemovalHandle
!macro customCheckAppRunning
  ${IfNot} ${isUpdated}
    ; CREATE_NEW, FILE_FLAG_DELETE_ON_CLOSE. Never open an existing file.
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\.pb-removing", i 0x40000000, i 7, p 0, i 1, i 0x04000000, p 0) p.r0'
    StrCpy $pbRemovalHandle $0
  ${EndIf}
  !insertmacro _CHECK_APP_RUNNING
!macroend

; electron-builder normally removes the Programs entry even if RMDir fails.
; Keep the entry and the uninstaller usable while the launcher is locked.
!macro customRemoveFiles
  ${If} ${isUpdated}
    ; Preserve electron-builder's transactional replacement and rollback.
    CreateDirectory "$PLUGINSDIR\old-install"
    Push ""
    Call un.atomicRMDir
    Pop $R0
    ${If} $R0 != 0
      DetailPrint "File is busy, aborting: $R0"
      Push ""
      Call un.restoreFiles
      Pop $R0
      Abort "Could not move the old installation. Close PlayBound and retry."
    ${EndIf}
  ${Else}
    ${If} $pbRemovalHandle != ""
    ${AndIf} $pbRemovalHandle != -1
      StrCpy $0 $pbRemovalHandle
      System::Call 'kernel32::CloseHandle(p r0)'
    ${EndIf}
    !insertmacro pbRemoveLauncher
  ${EndIf}
  RMDir /r "$INSTDIR"
!macroend

!macro pbRemoveLauncher
  pb_remove_retry:
    IfFileExists "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0 pb_remove_done
    ClearErrors
    Delete "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    IfErrors pb_remove_busy
    IfFileExists "$INSTDIR\${APP_EXECUTABLE_FILENAME}" pb_remove_busy pb_remove_done
  pb_remove_busy:
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Windows could not remove $INSTDIR\${APP_EXECUTABLE_FILENAME}.$\r$\n$\r$\nClose PlayBound in the system tray and on any other signed-in accounts, then retry. If it is still locked, restart Windows and uninstall again." /SD IDCANCEL IDRETRY pb_remove_retry
    SetErrorLevel 1
    Abort "PlayBound is still installed. Close the launcher and try again."
  pb_remove_done:
!macroend

!macro customUnInstall
  ${IfNot} ${isUpdated}
    ; Windows can have separate per-user and all-users installations.
    ; Never remove the other scope or another user's files.
    ${If} $installMode == "all"
      ReadRegStr $R0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${Else}
      ReadRegStr $R0 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${EndIf}
    ${If} $R0 != ""
    ${AndIf} $R0 != $INSTDIR
    ${AndIf} ${FileExists} "$R0\${APP_EXECUTABLE_FILENAME}"
      MessageBox MB_OK|MB_ICONINFORMATION "A second copy of PlayBound is still installed at $R0. To remove it, open Installed apps again and uninstall the remaining PlayBound entry." /SD IDOK
    ${EndIf}
  ${EndIf}
!macroend
!endif

!macro pbProvisionStreaming
    ${IfNot} ${isUpdated}
    ${AndIfNot} ${Silent}
      ${If} ${UAC_IsInnerInstance}
        !insertmacro UAC_AsUser_GetGlobalVar $pbStreamChoice
      ${EndIf}
      ${If} $pbStreamChoice == ${BST_CHECKED}
        DetailPrint "Setting up Remote Play. Approve Rubylight if Windows asks."
        Push $R8
        Push $R9
        StrCpy $R8 "$appExe"
        StrCpy $R9 3
        ${If} ${UAC_IsInnerInstance}
          !insertmacro UAC_AsUser_Call Function pbInstallStreaming ${UAC_SYNCREGISTERS}
        ${Else}
          Call pbInstallStreaming
        ${EndIf}
        ${If} $R9 == 0
          StrCpy $pbStreamNote "Remote Play is installed. Link your PCs in Devices when you want to stream."
        ${ElseIf} $R9 == 1
          StrCpy $pbStreamNote "Nightjar needs attention. Choose Play remotely on a game to retry."
        ${ElseIf} $R9 == 2
          StrCpy $pbStreamNote "Rubylight needs attention. Open Devices to finish hosting setup."
        ${Else}
          StrCpy $pbStreamNote "Remote Play setup is incomplete. You can finish it later in Devices."
        ${EndIf}
        DetailPrint "$pbStreamNote"
        Pop $R9
        Pop $R8
        ClearErrors
      ${EndIf}
    ${EndIf}
!macroend

!macro customInstall
  ; Refresh existing shortcuts even when electron-builder keeps them on update.
  ; Keep the icon path stable for taskbar pins copied from these shortcuts.
  IfFileExists "$INSTDIR\resources\icons\playbound.ico" 0 brand_icon_done
    IfFileExists "$newStartMenuLink" 0 brand_desktop_icon
      CreateShortCut "$newStartMenuLink" "$appExe" "" "$INSTDIR\resources\icons\playbound.ico" 0 "" "" "${APP_DESCRIPTION}"
      WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
      System::Call 'shell32::SHChangeNotify(i 0x2000, i 0x1005, w "$newStartMenuLink", p 0)'
    brand_desktop_icon:
    IfFileExists "$newDesktopLink" 0 brand_icon_refresh
      CreateShortCut "$newDesktopLink" "$appExe" "" "$INSTDIR\resources\icons\playbound.ico" 0 "" "" "${APP_DESCRIPTION}"
      WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
      System::Call 'shell32::SHChangeNotify(i 0x2000, i 0x1005, w "$newDesktopLink", p 0)'
    brand_icon_refresh:
      System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
    brand_icon_done:

  !insertmacro pbProvisionStreaming

  ; NetBird (Virtual LAN) and ViGEmBus (controller support) are no longer
  ; offered in a Windows message box here. PlayBound's first-run setup screen
  ; explains each one in the launcher, links to its official site and installs
  ; it only if the player chooses to (renderer/firstRunSetup.js). The bundled
  ; installers stay in resources\ for that screen and for in-app repair.
  DetailPrint "Optional controller and Virtual LAN components are offered when PlayBound first opens."
!macroend
