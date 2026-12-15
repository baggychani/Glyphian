Option Explicit
Dim shell, exe, code, quote
Set shell = CreateObject("WScript.Shell")
quote = Chr(34)
exe = quote & WScript.Arguments(0) & quote
code = shell.Run(exe & " scripts\launch.mjs", 0, True)
If code <> 0 Then MsgBox "Glyphian could not start. Check glyphian.log in the project folder.", 48, "Glyphian"
