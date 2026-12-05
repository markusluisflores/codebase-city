# PostToolUse hook: format the one file Claude just wrote. JSON arrives on stdin; never blocks (exit 0).
try { $file = ([Console]::In.ReadToEnd() | ConvertFrom-Json).tool_input.file_path } catch { exit 0 }
if ($file -and (Test-Path -LiteralPath $file -PathType Leaf)) { npx prettier --write --ignore-unknown $file *> $null }
exit 0
