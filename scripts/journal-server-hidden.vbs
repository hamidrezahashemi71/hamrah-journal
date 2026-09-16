' Starts scripts\journal-server.cmd with no console window (window style 0), so logon shows nothing.
' This is what the shortcut in shell:startup points at. See scripts\README.md.
Dim fso, here
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run """" & here & "\journal-server.cmd""", 0, False
