const fs = require('fs');
const path = require('path');

// 0. Terminate any orphan nyx.exe and com.nyx.desktop webview2 instances, and free port 3000
try {
  const { execSync } = require('child_process');
  if (process.platform === 'win32') {
    try { execSync('taskkill /F /IM nyx.exe /T', { stdio: 'ignore' }); } catch {}
    try {
      execSync('powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name = \'msedgewebview2.exe\'\\" | Where-Object { $_.CommandLine -like \'*com.nyx.desktop*\' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"', { stdio: 'ignore' });
    } catch {}
    try {
      execSync('powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"', { stdio: 'ignore' });
    } catch {}
    // Allow Windows kernel to release EBWebView file handles cleanly
    try {
      execSync('timeout /t 1 /nobreak >nul 2>&1 || ping 127.0.0.1 -n 2 >nul', { stdio: 'ignore' });
    } catch {}
  } else {
    try { execSync('pkill -9 nyx', { stdio: 'ignore' }); } catch {}
  }
} catch (e) {
  // Silent fallback
}

// 2. Safely purge browser HTTP cache if needed, avoiding locking race conditions on EBWebView
try {
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    const httpCacheDir = path.join(localAppData, 'com.nyx.desktop', 'EBWebView', 'Default', 'Cache');
    if (fs.existsSync(httpCacheDir)) {
      try {
        fs.rmSync(httpCacheDir, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 });
      } catch (rmErr) {
        // Non-fatal if locked by running webview instance
      }
    }
  }
} catch (e) {
  // Silent fallback
}

// 3. Launch NYX Debug Console in a new terminal window (if not already running)
try {
  const { spawn, exec } = require('child_process');
  if (process.platform === 'win32') {
    let isListening = false;
    try {
      const out = execSync('netstat -ano | findstr :3099', { encoding: 'utf-8' });
      if (out && out.includes('LISTENING')) {
        isListening = true;
      }
    } catch {}
    if (!isListening) {
      const child = spawn('cmd.exe', ['/c', 'start', 'cmd.exe', '/k', 'title NYX Debug Console & node scripts/debug-console.cjs'], { 
        detached: true, 
        stdio: 'ignore' 
      });
      child.unref();
      console.log('[pre-dev] Spawned NYX Debug Console');
    } else {
      console.log('[pre-dev] NYX Debug Console is already running on port 3099');
    }
  } else if (process.platform === 'darwin') {
    // macOS
    exec('osascript -e \'tell application "Terminal" to do script "cd ' + process.cwd() + ' && node scripts/debug-console.cjs"\'');
  } else {
    // Linux (GNOME terminal as fallback)
    exec('gnome-terminal -- node scripts/debug-console.cjs');
  }
} catch (e) {
  console.error('[pre-dev] Error launching Debug Console:', e.message);
}

