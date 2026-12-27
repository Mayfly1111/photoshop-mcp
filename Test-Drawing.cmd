@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
set "NODE_EXE="
for %%I in (node.exe) do set "NODE_EXE=%%~$PATH:I"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE (
  echo Node.js not found. Install Node.js and add it to PATH.
  set "KIT_EXIT=1"
  goto finish
)
echo Photoshop drawing test. Creates test artwork and files. Leave the test canvas active.
"%NODE_EXE%" server\verify.cjs --drawing
set "KIT_EXIT=%errorlevel%"
:finish
popd
if not defined ADOBE_MCP_NO_PAUSE pause
exit /b %KIT_EXIT%
