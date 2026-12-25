; 千千静听复刻版 · 安装时注册音乐文件关联与专属图标

!macro assoc_ext ext
  WriteRegStr HKCU "Software\Classes\.${ext}" "" "TTPlayerClassic.${ext}"
  WriteRegStr HKCU "Software\Classes\TTPlayerClassic.${ext}" "" "千千静听音频文件 (.${ext})"
  WriteRegStr HKCU "Software\Classes\TTPlayerClassic.${ext}\DefaultIcon" "" "$INSTDIR\resources\app.asar.unpacked\build\assets\file-${ext}.ico"
  WriteRegStr HKCU "Software\Classes\TTPlayerClassic.${ext}\shell\open" "" "用千千静听播放"
  WriteRegStr HKCU "Software\Classes\TTPlayerClassic.${ext}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
!macroend

!macro unassoc_ext ext
  DeleteRegKey HKCU "Software\Classes\TTPlayerClassic.${ext}"
  ReadRegStr $0 HKCU "Software\Classes\.${ext}" ""
  StrCmp $0 "TTPlayerClassic.${ext}" 0 +2
  DeleteRegKey HKCU "Software\Classes\.${ext}"
!macroend

!macro customInstall
  !insertmacro assoc_ext mp3
  !insertmacro assoc_ext flac
  !insertmacro assoc_ext wav
  !insertmacro assoc_ext m4a
  !insertmacro assoc_ext ogg
  !insertmacro assoc_ext ape
  !insertmacro assoc_ext lrc
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\audio\shell\TTPlayerClassic" "" "用千千静听播放"
  WriteRegStr HKCU "Software\Classes\SystemFileAssociations\audio\shell\TTPlayerClassic\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro customUnInstall
  !insertmacro unassoc_ext mp3
  !insertmacro unassoc_ext flac
  !insertmacro unassoc_ext wav
  !insertmacro unassoc_ext m4a
  !insertmacro unassoc_ext ogg
  !insertmacro unassoc_ext ape
  !insertmacro unassoc_ext lrc
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\audio\shell\TTPlayerClassic"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
