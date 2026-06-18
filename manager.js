const { fork, spawn, execSync } = require('child_process');
const path = require('path');
const readline = require('readline');

const profiles = require('./profiles.json');

if (!profiles || profiles.length === 0) {
    console.error('No profiles found in profiles.json');
    process.exit(1);
}

const children = [];
const childStates = new Map();
const gridPositions = new Map();
let lockMonitor = null;

function getScreenSize() {
    try {
        const out = execSync(
            `powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width; [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Height"`,
            { encoding: 'utf8', timeout: 5000 }
        );
        const [w, h] = out.trim().split(/\r?\n/).filter(Boolean).map(Number);
        return { width: w || 1920, height: h || 1080 };
    } catch { return { width: 1920, height: 1080 }; }
}

const MAX_GRID_COLS = 4;
const MAX_CELL_ASPECT = 1.2;

function bestGrid(n) {
    if (n <= 0) return { cols: 1, rows: 1 };
    const { width, height } = getScreenSize();

    let cols = Math.min(n, MAX_GRID_COLS);
    let rows = 1;

    while (rows < n) {
        if (cols * rows >= n) {
            const cellW = width / cols;
            const cellH = height / rows;
            if (cellH / cellW <= MAX_CELL_ASPECT) break;
        }
        rows++;
        if (cols * rows < n) {
            cols = Math.ceil(n / rows);
            if (cols > MAX_GRID_COLS) { cols = MAX_GRID_COLS; rows = Math.ceil(n / cols); }
        }
    }

    return { cols, rows };
}

function calculateGridPositions() {
    const { width, height } = getScreenSize();
    const n = profiles.length;
    if (n === 0) return;
    const { cols, rows } = bestGrid(n);
    const baseH = Math.floor(height / rows);
    const remH = height - baseH * rows;
    let i = 0, y = 0;
    for (let row = 0; row < rows; row++) {
        const h = baseH + (row < remH ? 1 : 0);
        const count = Math.min(cols, n - row * cols);
        const baseW = Math.floor(width / count);
        const remW = width - baseW * count;
        let x = 0;
        for (let col = 0; col < count; col++) {
            const w = baseW + (col < remW ? 1 : 0);
            gridPositions.set(profiles[i].name, { x, y, width: w, height: h });
            x += w;
            i++;
        }
        y += h;
    }
}

calculateGridPositions();

function getChild(name) {
    return children.find(c => c.profile === name);
}

function resolveProfile(input) {
    const id = Number(input);
    if (!isNaN(id)) return profiles.find(p => p.id === id);
    return profiles.find(p => p.name === input);
}

function resolveProfiles(input) {
    if (!input) return [];
    return input.split(',').map(s => s.trim()).filter(Boolean).map(s => {
        return resolveProfile(s) || { name: s, discordUserId: '' };
    });
}

function startProfile(profile) {
    const { name, discordUserId = '' } = profile;
    if (getChild(name)) {
        console.log(`[MANAGER] ${name} already running`);
        return;
    }

    const pos = gridPositions.get(profile.name) || {};

    const child = fork(path.resolve('./index.js'), ['--profile', name], {
        stdio: ['pipe', 'inherit', 'inherit', 'ipc'],
        env: {
            ...process.env,
            DISCORD_USER_ID: discordUserId,
            ...(pos.x !== undefined ? {
                WINDOW_X: String(pos.x),
                WINDOW_Y: String(pos.y),
                WINDOW_W: String(pos.width),
                WINDOW_H: String(pos.height),
            } : {}),
        },
    });

    child.on('exit', (code) => {
        console.log(`[${name}] Exited with code ${code}`);
        const idx = children.findIndex(c => c.child === child);
        if (idx !== -1) children.splice(idx, 1);
        childStates.delete(name);
    });

    child.on('error', (err) => {
        console.error(`[${name}] Error:`, err.message);
        const idx = children.findIndex(c => c.child === child);
        if (idx !== -1) children.splice(idx, 1);
        childStates.delete(name);
    });

    child.on('message', (msg) => {
        if (msg && msg.type === 'state') childStates.set(name, msg);
    });

    childStates.set(name, { autoSpawn: false, autoFish: false });
    children.push({ profile: name, child });
    console.log(`[MANAGER] Started profile: ${name}`);
}

function stopProfile(name) {
    const entry = getChild(name);
    if (!entry) {
        console.log(`[MANAGER] ${name} not running`);
        return;
    }
    entry.child.kill('SIGINT');
    console.log(`[MANAGER] Stopped profile: ${name}`);
}

function sendCommand(target, cmd) {
    const entry = getChild(target);
    if (entry) {
        entry.child.stdin?.write(cmd + '\n');
    } else {
        console.log(`[MANAGER] ${target} not running`);
    }
}

function broadcastToAll(msg) {
    children.forEach(({ child }) => {
        if (child.connected) child.send(msg);
    });
}

function startLockMonitor() {
    let lastLockTime = 0, lastUnlockTime = 0;
    const DEBOUNCE_MS = 3000;
    const script = `
Add-Type @'
    using System; using System.Runtime.InteropServices;
    public class LockCheck {
        [DllImport("user32.dll")] public static extern IntPtr OpenInputDesktop(uint f,bool i,uint a);
        [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr h);
        public static bool IsLocked() {
            IntPtr d = OpenInputDesktop(0,false,0x0100);
            if(d==IntPtr.Zero) return true;
            CloseDesktop(d); return false;
        }
    }
'@
$p=$false; while(1){$c=[LockCheck]::IsLocked(); if($c-ne$p){if($c){'LOCK'}else{'UNLOCK'}} $p=$c; Start-Sleep 1}
    `.trim();
    lockMonitor = spawn('powershell', ['-NoProfile', '-Command', script], { stdio: 'pipe' });
    lockMonitor.stdout.on('data', (data) => {
        const lines = data.toString().split('\n').filter(Boolean);
        for (const line of lines) {
            const t = line.trim();
            const now = Date.now();
            if (t === 'LOCK' && now - lastLockTime > DEBOUNCE_MS) {
                lastLockTime = now;
                console.log('[LOCK] 🚨 Màn hình bị khóa, tắt auto modes...');
                broadcastToAll('lock');
            } else if (t === 'UNLOCK' && now - lastUnlockTime > DEBOUNCE_MS) {
                lastUnlockTime = now;
                console.log('[LOCK] 🔓 Màn hình đã mở khóa!');
                const { execSync } = require('child_process');
                try {
                    execSync(`
                        Add-Type -AssemblyName System.Windows.Forms;
                        [System.Windows.Forms.MessageBox]::Show(
                            "Màn hình đã mở khóa! Click OK để restore auto modes.",
                            "🔓 Unlocked",
                            [System.Windows.Forms.MessageBoxButtons]::OK,
                            [System.Windows.Forms.MessageBoxIcon]::Information,
                            [System.Windows.Forms.MessageBoxDefaultButton]::Button1,
                            [System.Windows.Forms.MessageBoxOptions]::DefaultDesktopOnly
                        );
                    `, { shell: 'powershell', timeout: 0 });
                    children.forEach(({ child }) => child.send({ type: 'restoreState' }));
                } catch {}
            }
        }
    });
    lockMonitor.on('exit', (code) => {
        if (code !== 0 && lockMonitor) {
            console.log(`[LOCK] Monitor chết (code ${code}), restart...`);
            lockMonitor = null;
            startLockMonitor();
        }
    });
}

function printHelp() {
    console.log(`
  l / list                    List profiles
  s / s <id|name>             Toggle spawn
  f / f <id|name>             Toggle fish
  c / c <id|name>             Thoát break sớm
  i <id|name>                 Info
  start all                   Start all profiles
  start <id|name,...>         Start profile(s) (ID or name, comma-separated)
  stop <id|name>              Stop profile
  restart <id|name>           Restart profile
  e / exit                    Stop all
  h / help                    Help
`);
}

function setupInputHandler() {
    rl.on('line', (line) => {
        const parts = line.trim().split(/\s+/);
        const cmd = parts[0]?.toLowerCase();
        const arg = parts.slice(1).join(' ');

        if (cmd === 'l' || cmd === 'list') {
            console.log(`\nProfiles (${profiles.length}):`);
            profiles.forEach(p => {
                const running = !!getChild(p.name);
                console.log(`  ${running ? '🟢' : '🔴'} [${p.id}] ${p.name}`);
            });
            console.log();
        } else if (cmd === 'start') {
            if (arg === 'all') {
                profiles.forEach(p => startProfile(p));
            } else if (arg) {
                resolveProfiles(arg).forEach(p => startProfile(p));
            }
        } else if (cmd === 'stop' && arg) {
            const p = resolveProfile(arg);
            stopProfile(p ? p.name : arg);
        } else if (cmd === 'restart' && arg) {
            const p = resolveProfile(arg);
            if (p) {
                stopProfile(p.name);
                setTimeout(() => startProfile(p), 2000);
            } else {
                console.log(`[MANAGER] ${arg} not found in profiles.json`);
            }
        } else if (cmd === 'c' && arg) {
            const p = resolveProfile(arg);
            sendCommand(p ? p.name : arg, cmd);
        } else if (cmd === 'c') {
            children.forEach(({ child }) => child.stdin?.write(cmd + '\n'));
        } else if ((cmd === 's' || cmd === 'f' || cmd === 'i') && arg) {
            const p = resolveProfile(arg);
            sendCommand(p ? p.name : arg, cmd);
        } else if (cmd === 's') {
            const anyOn = [...childStates.values()].some(s => s.autoSpawn);
            const target = anyOn ? false : true;
            console.log(`[MANAGER] Sync Spawn → ${target ? 'ON' : 'OFF'}`);
            children.forEach(({ child }) => child.send({ type: 'setSpawn', value: target }));
        } else if (cmd === 'f') {
            const anyOn = [...childStates.values()].some(s => s.autoFish);
            const target = anyOn ? false : true;
            console.log(`[MANAGER] Sync Fish → ${target ? 'ON' : 'OFF'}`);
            children.forEach(({ child }) => child.send({ type: 'setFish', value: target }));
        } else if (cmd === 'i') {
            children.forEach(({ child }) => child.stdin?.write('i\n'));
        } else if (cmd === 'e' || cmd === 'exit') {
            console.log('[MANAGER] Stopping all children...');
            children.forEach(({ child }) => child.kill('SIGINT'));
            if (lockMonitor) { lockMonitor.kill(); lockMonitor = null; }
            setTimeout(() => process.exit(), 3000);
        } else if (cmd === 'h' || cmd === 'help') {
            printHelp();
        } else if (cmd) {
            console.log(`[MANAGER] Unknown: ${line.trim()}. Type "h" for help.`);
        }
    });
}

process.on('SIGINT', () => {
    console.log('\n[MANAGER] Stopping all children...');
    children.forEach(({ child }) => child.kill('SIGINT'));
    if (lockMonitor) { lockMonitor.kill(); lockMonitor = null; }
    setTimeout(() => process.exit(), 3000);
});

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

console.log(`[MANAGER] ${profiles.length} profile(s) available:\n`);
profiles.forEach(p => console.log(`  [${p.id}] ${p.name}`));
console.log();
rl.question('Start which profiles? (IDs or names, comma-separated, "all", or Enter to skip): ', (answer) => {
    const input = answer.trim();
    if (input.toLowerCase() === 'all') {
        profiles.forEach(p => startProfile(p));
    } else if (input) {
        resolveProfiles(input).forEach(p => startProfile(p));
    }
    console.log();
    setupInputHandler();
    printHelp();
    startLockMonitor();
});