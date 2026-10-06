' Starts scripts\connector.cmd with no console window (window style 0), so logon shows nothing.
' This is what the connector's shortcut in shell:startup points at. See scripts\README.md.
'
' Window style 0 hides the window; it does not take the console away. That distinction is the whole
' of D-239: a connector with NO console at all got exit 0xC0000142 from `tasklist` and reported an
' open terminal as closed. A hidden console is still a console, which is why this chain is the one
' the journal server already uses and why the proof for it is a real logon, not a guess.
Dim fso, here
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run """" & here & "\connector.cmd""", 0, False
