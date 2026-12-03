; SPDX-License-Identifier: MIT
; Copyright (c) 2026 Carson McRae
;
; Purpose: Collect optional engine choices in the direct installer.
; Scope: An unchecked custom page for interactive setup, and a small settings handoff after
;   installation. Tauri includes this file before declaring its mode and bundle variables.
; Does NOT belong: Core setup, downloads, hardware detection or engine installation.

!include LogicLib.nsh
!include nsDialogs.nsh

Var TtsSetupPiper
Var TtsSetupClone
Var TtsSetupDesigner
Var TtsSetupCuda
Var TtsSetupAssistant
Var TtsSetupPiperState
Var TtsSetupCloneState
Var TtsSetupDesignerState
Var TtsSetupCudaState
Var TtsSetupAssistantState
Var TtsSetupSelections

!macro TTSNATIVE_SETUP_CHECKBOX Y LABEL HANDLE STATE
  ${NSD_CreateCheckbox} 0 ${Y} 100% 12u "${LABEL}"
  Pop ${HANDLE}
  ${If} ${STATE} == ${BST_CHECKED}
    ${NSD_Check} ${HANDLE}
  ${EndIf}
!macroend

!macro TTSNATIVE_SETUP_SELECTION HANDLE STATE ID
  ${NSD_GetState} ${HANDLE} ${STATE}
  ${If} ${STATE} == ${BST_CHECKED}
    StrCpy $0 "${ID}$\r$\n"
    StrCpy $TtsSetupSelections "$TtsSetupSelections$0"
  ${EndIf}
!macroend

Page custom TTSNativeSetupChoices TTSNativeReadSetupChoices

Function TTSNativeSetupChoices
  ; Match the pinned Tauri template's GetOptions calls. Its mode variables are declared later.
  ${If} ${Silent}
    Abort
  ${EndIf}
  ${GetOptions} $CMDLINE "/P" $0
  ${IfNot} ${Errors}
    Abort
  ${EndIf}
  ${GetOptions} $CMDLINE "/UPDATE" $0
  ${IfNot} ${Errors}
    Abort
  ${EndIf}

  !insertmacro MUI_HEADER_TEXT "Optional features" "Choose what to set up after installing TTSNative."
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 28u "The reader and its built-in voices are included. Review any extras you select in TTSNative. Downloads only start when you confirm them there."
  Pop $0
  !insertmacro TTSNATIVE_SETUP_CHECKBOX 33u "&Piper voice packs" $TtsSetupPiper $TtsSetupPiperState
  !insertmacro TTSNATIVE_SETUP_CHECKBOX 52u "Voice &cloning (Chatterbox)" $TtsSetupClone $TtsSetupCloneState
  !insertmacro TTSNATIVE_SETUP_CHECKBOX 71u "Voice &Designer (Qwen)" $TtsSetupDesigner $TtsSetupDesignerState
  !insertmacro TTSNATIVE_SETUP_CHECKBOX 90u "&NVIDIA acceleration for Kokoro" $TtsSetupCuda $TtsSetupCudaState
  !insertmacro TTSNATIVE_SETUP_CHECKBOX 109u "Local AI &Assistant (requires extra disk space)" $TtsSetupAssistant $TtsSetupAssistantState
  nsDialogs::Show
FunctionEnd

Function TTSNativeReadSetupChoices
  StrCpy $TtsSetupSelections ""
  !insertmacro TTSNATIVE_SETUP_SELECTION $TtsSetupPiper $TtsSetupPiperState "piper"
  !insertmacro TTSNATIVE_SETUP_SELECTION $TtsSetupClone $TtsSetupCloneState "chatterbox"
  !insertmacro TTSNATIVE_SETUP_SELECTION $TtsSetupDesigner $TtsSetupDesignerState "qwen-designer"
  !insertmacro TTSNATIVE_SETUP_SELECTION $TtsSetupCuda $TtsSetupCudaState "kokoro-cuda"
  !insertmacro TTSNATIVE_SETUP_SELECTION $TtsSetupAssistant $TtsSetupAssistantState "local-assistant"
FunctionEnd

!macro TTSNATIVE_RECORD_SETUP_COMPONENTS
  ${IfNot} ${Silent}
  ${AndIf} $PassiveMode <> 1
  ${AndIf} $UpdateMode <> 1
  ${AndIf} $TtsSetupSelections != ""
    ; Publish a complete file beside the app's other user-local setup settings. A failed write
    ; leaves any earlier choices intact and does not affect the core installation.
    Push $R0
    Push $R1
    Push $R2
    ${If} ${Errors}
      StrCpy $R2 1
    ${Else}
      StrCpy $R2 0
    ${EndIf}
    ClearErrors
    CreateDirectory "$LOCALAPPDATA\${BUNDLEID}"
    GetTempFileName $R0 "$LOCALAPPDATA\${BUNDLEID}"
    ${IfNot} ${Errors}
      FileOpen $R1 "$R0" w
      ${IfNot} ${Errors}
        FileWrite $R1 "TTSNative-components-1$\r$\n$TtsSetupSelections"
        FileClose $R1
        ${IfNot} ${Errors}
          ; MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH, with both files in the same folder.
          System::Call 'kernel32::MoveFileExW(w "$R0", w "$LOCALAPPDATA\${BUNDLEID}\setup-components.txt", i 9) i'
        ${EndIf}
      ${EndIf}
      Delete "$R0"
    ${EndIf}
    ${If} $R2 = 1
      SetErrors
    ${Else}
      ClearErrors
    ${EndIf}
    Pop $R2
    Pop $R1
    Pop $R0
  ${EndIf}
!macroend
