; PlayBound NSIS hooks: refresh branded shortcuts. Optional network/controller
; components are explained and installed from the launcher's first-run setup.

!macro customInstall
  ; Refresh existing shortcuts even when electron-builder keeps them on update.
  ; A versioned icon path prevents Explorer from reusing the previous brand mark.
  IfFileExists "$INSTDIR\resources\icons\playbound-${VERSION}.ico" 0 brand_icon_done
    IfFileExists "$newStartMenuLink" 0 brand_desktop_icon
      CreateShortCut "$newStartMenuLink" "$appExe" "" "$INSTDIR\resources\icons\playbound-${VERSION}.ico" 0 "" "" "${APP_DESCRIPTION}"
      WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
      System::Call 'shell32::SHChangeNotify(i 0x2000, i 0x1005, w "$newStartMenuLink", p 0)'
    brand_desktop_icon:
    IfFileExists "$newDesktopLink" 0 brand_icon_refresh
      CreateShortCut "$newDesktopLink" "$appExe" "" "$INSTDIR\resources\icons\playbound-${VERSION}.ico" 0 "" "" "${APP_DESCRIPTION}"
      WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
      System::Call 'shell32::SHChangeNotify(i 0x2000, i 0x1005, w "$newDesktopLink", p 0)'
    brand_icon_refresh:
      System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
    brand_icon_done:

  ; NetBird (Virtual LAN) and ViGEmBus (controller support) are no longer
  ; offered in a Windows message box here. PlayBound's first-run setup screen
  ; explains each one in the launcher, links to its official site and installs
  ; it only if the player chooses to (renderer/firstRunSetup.js). The bundled
  ; installers stay in resources\ for that screen and for in-app repair.
  DetailPrint "Optional controller and Virtual LAN components are offered when PlayBound first opens."
!macroend
