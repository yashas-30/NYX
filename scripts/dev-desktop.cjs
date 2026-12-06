const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// 1. Run pre-dev cleanups (orphans, cache, debug console)
require('./pre-dev.cjs');

// 2. Resolve MSVC Build Environment on Windows if link.exe is not in PATH
if (process.platform === 'win32') {
  let hasLink = false;
  try {
    execSync('where.exe link.exe', { stdio: 'ignore' });
    hasLink = true;
  } catch {}

  if (!hasLink) {
    const vswhere = path.join(
      process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
      'Microsoft Visual Studio',
      'Installer',
      'vswhere.exe'
    );

    if (fs.existsSync(vswhere)) {
      try {
        const vsPath = execSync(`"${vswhere}" -latest -products * -property installationPath`, {
          encoding: 'utf-8',
        }).trim();
        const vcvars = path.join(vsPath, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat');
        if (fs.existsSync(vcvars)) {
          const envOut = execSync(`cmd.exe /s /c ""${vcvars}" >nul 2>&1 && set"`, {
            encoding: 'utf-8',
          });
          for (const line of envOut.split('\r\n')) {
            const eqIdx = line.indexOf('=');
            if (eqIdx > 0) {
              const key = line.slice(0, eqIdx);
              const val = line.slice(eqIdx + 1);
              process.env[key] = val;
            }
          }
          console.log('[dev:desktop] Loaded Visual Studio MSVC environment');
        }
      } catch (err) {
        console.warn('[dev:desktop] Could not automatically load MSVC environment:', err.message);
      }
    }
  }

  // Ensure Cargo bin is in PATH
  const userProfile = process.env.USERPROFILE || '';
  const cargoBin = path.join(userProfile, '.cargo', 'bin');
  if (fs.existsSync(cargoBin) && !process.env.PATH.includes(cargoBin)) {
    process.env.PATH = `${cargoBin};${process.env.PATH}`;
  }
}

// 3. Set Node options
process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS || ''} --max-old-space-size=2048`.trim();

// 4. Spawn tauri dev
const isWindows = process.platform === 'win32';
const tauriCmd = isWindows ? 'tauri.cmd' : 'tauri';
const tauriBin = path.join(__dirname, '..', 'node_modules', '.bin', tauriCmd);

const runner = fs.existsSync(tauriBin) ? tauriBin : (isWindows ? 'pnpm.cmd' : 'pnpm');
const args = fs.existsSync(tauriBin) ? ['dev'] : ['tauri', 'dev'];

console.log(`[dev:desktop] Launching Tauri Desktop Dev Server...`);
const child = spawn(runner, args, {
  cwd: path.resolve(__dirname, '..'),
  env: process.env,
  stdio: 'inherit',
  shell: isWindows,
});

function cleanup() {
  try {
    if (process.platform === 'win32') {
      try { execSync('taskkill /F /IM nyx.exe /T', { stdio: 'ignore' }); } catch {}
      try {
        execSync('powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name = \'msedgewebview2.exe\'\\" | Where-Object { $_.CommandLine -like \'*com.nyx.desktop*\' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"', { stdio: 'ignore' });
      } catch {}
      try {
        execSync('powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"', { stdio: 'ignore' });
      } catch {}
    } else {
      try { execSync('pkill -9 nyx', { stdio: 'ignore' }); } catch {}
    }
  } catch {}
}

process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });

child.on('exit', (code, signal) => {
  cleanup();
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});
