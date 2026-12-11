@echo off
title GESTR
cd /d "%~dp0" || exit /b 1
call npm.cmd start
if errorlevel 1 (
  echo.
  echo GESTR could not start. Read the message above.
  pause
  exit /b 1
)
