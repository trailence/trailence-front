
@echo off
setlocal EnableDelayedExpansion

set "EXCLUDED=node_modules .git .angular src www"

call :scan "%CD%"
exit /b

:scan
set "DIR=%~1"

if exist "%DIR%\package.json" if exist "%DIR%\package-lock.json" (
    echo.
    echo ==========================================
    echo Checking: %DIR%
    echo ==========================================
    pushd "%DIR%"
    call npm outdated
    popd
)

for /d %%D in ("%DIR%\*") do (
    set "SKIP=0"
    for %%E in (%EXCLUDED%) do (
        if /i "%%~nxD"=="%%E" set "SKIP=1"
    )
    if "!SKIP!"=="0" call :scan "%%~fD"
)

exit /b
