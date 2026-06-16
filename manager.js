const { fork } = require('child_process');
const path = require('path');
const readline = require('readline');

const profiles = require('./profiles.json');

if (!profiles || profiles.length === 0) {
    console.error('No profiles found in profiles.json');
    process.exit(1);
}

const children = [];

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

    const child = fork(path.resolve('./index.js'), ['--profile', name], {
        stdio: ['pipe', 'inherit', 'inherit', 'ipc'],
        env: { ...process.env, DISCORD_USER_ID: discordUserId },
    });

    child.on('exit', (code) => {
        console.log(`[${name}] Exited with code ${code}`);
        const idx = children.findIndex(c => c.child === child);
        if (idx !== -1) children.splice(idx, 1);
    });

    child.on('error', (err) => {
        console.error(`[${name}] Error:`, err.message);
    });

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
        } else if (cmd === 's' || cmd === 'f') {
            children.forEach(({ child }) => child.stdin?.write(cmd + '\n'));
        } else if (cmd === 'e' || cmd === 'exit') {
            console.log('[MANAGER] Stopping all children...');
            children.forEach(({ child }) => child.kill('SIGINT'));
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
});