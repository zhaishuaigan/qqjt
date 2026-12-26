; 千千静听复刻版 · 安装时选择关联音乐文件格式并注册专属图标
!include nsDialogs.nsh
!include LogicLib.nsh

!ifndef BUILD_UNINSTALLER
Var assocDialog
Var assocMp3
Var assocFlac
Var assocWav
Var assocM4a
Var assocOgg
Var assocApe
Var assocLrc
Var assocAny
Var hwndMp3
Var hwndFlac
Var hwndWav
Var hwndM4a
Var hwndOgg
Var hwndApe
Var hwndLrc

; 静默安装不显示选择页，默认关联全部格式
!macro customInit
  StrCpy $assocMp3 "1"
  StrCpy $assocFlac "1"
  StrCpy $assocWav "1"
  StrCpy $assocM4a "1"
  StrCpy $assocOgg "1"
  StrCpy $assocApe "1"
  StrCpy $assocLrc "1"
  StrCpy $assocAny "1"
!macroend

; 在「选择安装位置」之后、「开始安装」之前插入格式选择页
!macro customPageAfterChangeDir
  Page custom AssocPageShow AssocPageLeave
!macroend

Function AssocSelectAll
  ${NSD_SetState} $hwndMp3 1
  ${NSD_SetState} $hwndFlac 1
  ${NSD_SetState} $hwndWav 1
  ${NSD_SetState} $hwndM4a 1
  ${NSD_SetState} $hwndOgg 1
  ${NSD_SetState} $hwndApe 1
  ${NSD_SetState} $hwndLrc 1
FunctionEnd

Function AssocSelectNone
  ${NSD_SetState} $hwndMp3 0
  ${NSD_SetState} $hwndFlac 0
  ${NSD_SetState} $hwndWav 0
  ${NSD_SetState} $hwndM4a 0
  ${NSD_SetState} $hwndOgg 0
  ${NSD_SetState} $hwndApe 0
  ${NSD_SetState} $hwndLrc 0
FunctionEnd

Function AssocPageShow
  ${If} ${Silent}
    Abort
  ${EndIf}

  GetDlgItem $0 $HWNDPARENT 1037
  System::Call 'user32::SetWindowText(i $0, t "选择关联文件格式")'
  GetDlgItem $0 $HWNDPARENT 1038
  System::Call 'user32::SetWindowText(i $0, t "勾选后双击此类文件将直接使用千千静听打开")'

  nsDialogs::Create 1018
  Pop $assocDialog
  ${If} $assocDialog == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 4u 100% 22u "请选择需要关联的音乐文件格式（勾选后双击文件即可用千千静听播放）："
  Pop $0

  ${NSD_CreateCheckbox} 8u 32u 44% 12u "MP3 音频 (.mp3)"
  Pop $hwndMp3
  ${NSD_SetState} $hwndMp3 $assocMp3
  ${NSD_CreateCheckbox} 8u 48u 44% 12u "FLAC 无损 (.flac)"
  Pop $hwndFlac
  ${NSD_SetState} $hwndFlac $assocFlac
  ${NSD_CreateCheckbox} 8u 64u 44% 12u "WAV 音频 (.wav)"
  Pop $hwndWav
  ${NSD_SetState} $hwndWav $assocWav
  ${NSD_CreateCheckbox} 8u 80u 44% 12u "M4A / AAC (.m4a)"
  Pop $hwndM4a
  ${NSD_SetState} $hwndM4a $assocM4a

  ${NSD_CreateCheckbox} 52% 32u 44% 12u "OGG 音频 (.ogg)"
  Pop $hwndOgg
  ${NSD_SetState} $hwndOgg $assocOgg
  ${NSD_CreateCheckbox} 52% 48u 44% 12u "APE 无损 (.ape)"
  Pop $hwndApe
  ${NSD_SetState} $hwndApe $assocApe
  ${NSD_CreateCheckbox} 52% 64u 44% 12u "LRC 歌词 (.lrc)"
  Pop $hwndLrc
  ${NSD_SetState} $hwndLrc $assocLrc

  ${NSD_CreateButton} 8u 102u 42u 14u "全选"
  Pop $0
  ${NSD_OnClick} $0 AssocSelectAll
  ${NSD_CreateButton} 56u 102u 42u 14u "全不选"
  Pop $0
  ${NSD_OnClick} $0 AssocSelectNone

  ${NSD_CreateLabel} 0 122u 100% 14u "提示：未勾选的格式不会被关联；可随时在「音乐文件管理」中一键关联。"
  Pop $0

  nsDialogs::Show
FunctionEnd

Function AssocPageLeave
  ${NSD_GetState} $hwndMp3 $assocMp3
  ${NSD_GetState} $hwndFlac $assocFlac
  ${NSD_GetState} $hwndWav $assocWav
  ${NSD_GetState} $hwndM4a $assocM4a
  ${NSD_GetState} $hwndOgg $assocOgg
  ${NSD_GetState} $hwndApe $assocApe
  ${NSD_GetState} $hwndLrc $assocLrc

  StrCpy $assocAny "0"
  ${If} $assocMp3 == "1"
  ${OrIf} $assocFlac == "1"
  ${OrIf} $assocWav == "1"
  ${OrIf} $assocM4a == "1"
  ${OrIf} $assocOgg == "1"
  ${OrIf} $assocApe == "1"
  ${OrIf} $assocLrc == "1"
    StrCpy $assocAny "1"
  ${EndIf}
FunctionEnd
!endif

!macro assoc_ext ext
  WriteRegStr HKCU "Software\Classes\.${ext}" "" "TTPlayerClassic.${ext}"
  WriteRegStr HKCU "Software\Classes\TTPlayerClassic.${ext}" "" "千千静听音频文件 (.${ext})"
  WriteRegStr HKCU "Software\Classes\TTPlayerClassic.${ext}\DefaultIcon" "" "$INSTDIR\resources\app.asar.unpacked\build\assets\file-${ext}.ico"
  WriteRegStr HKCU "Software\Classes\TTPlayerClassic.${ext}\shell\open" "" "用千千静听播放"
  WriteRegStr HKCU "Software\Classes\TTPlayerClassic.${ext}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
!macroend

; 仅清理由本软件注册的格式关联，避免误删其他程序设置
!macro unassoc_ext ext
  ReadRegStr $0 HKCU "Software\Classes\.${ext}" ""
  ${If} $0 == "TTPlayerClassic.${ext}"
    DeleteRegKey HKCU "Software\Classes\TTPlayerClassic.${ext}"
    DeleteRegKey HKCU "Software\Classes\.${ext}"
  ${EndIf}
!macroend

!macro customInstall
  ${If} $assocMp3 == "1"
    !insertmacro assoc_ext mp3
  ${Else}
    !insertmacro unassoc_ext mp3
  ${EndIf}
  ${If} $assocFlac == "1"
    !insertmacro assoc_ext flac
  ${Else}
    !insertmacro unassoc_ext flac
  ${EndIf}
  ${If} $assocWav == "1"
    !insertmacro assoc_ext wav
  ${Else}
    !insertmacro unassoc_ext wav
  ${EndIf}
  ${If} $assocM4a == "1"
    !insertmacro assoc_ext m4a
  ${Else}
    !insertmacro unassoc_ext m4a
  ${EndIf}
  ${If} $assocOgg == "1"
    !insertmacro assoc_ext ogg
  ${Else}
    !insertmacro unassoc_ext ogg
  ${EndIf}
  ${If} $assocApe == "1"
    !insertmacro assoc_ext ape
  ${Else}
    !insertmacro unassoc_ext ape
  ${EndIf}
  ${If} $assocLrc == "1"
    !insertmacro assoc_ext lrc
  ${Else}
    !insertmacro unassoc_ext lrc
  ${EndIf}

  ${If} $assocAny == "1"
    WriteRegStr HKCU "Software\Classes\SystemFileAssociations\audio\shell\TTPlayerClassic" "" "用千千静听播放"
    WriteRegStr HKCU "Software\Classes\SystemFileAssociations\audio\shell\TTPlayerClassic\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  ${Else}
    DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\audio\shell\TTPlayerClassic"
  ${EndIf}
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
