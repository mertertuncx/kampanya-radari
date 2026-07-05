@echo off
REM Sosyal Nabız gözetimsiz yenileme — Windows Task Scheduler başlatıcısı.
REM Kendi konumundan worktree köküne geçer (taşınabilir), node sarmalayıcıyı
REM çalıştırır, çıktıyı gitignore'lu scripts\.cache\ altına loglar.
cd /d "%~dp0.."
if not exist "scripts\.cache" mkdir "scripts\.cache"
echo. >> "scripts\.cache\social-refresh.log"
echo ===== %DATE% %TIME% ===== >> "scripts\.cache\social-refresh.log"
node "scripts\refresh-social.mjs" >> "scripts\.cache\social-refresh.log" 2>&1
