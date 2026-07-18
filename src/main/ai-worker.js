const { spawn } = require('child_process');
const path = require('path');

let proc = null;
let pendingResolve = null;
let pendingReject = null;
let buffer = '';
let startupDone = false;
let startupQueue = [];
const PYTHON_DIR = path.join(__dirname, '..', '..', 'python_ai');

function start() {
    if (proc) return;
    proc = spawn('python', ['predict_worker.py'], {
        cwd: PYTHON_DIR,
        stdio: ['pipe', 'pipe', 'pipe']
    });
    proc.stdout.on('data', (chunk) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
            if (!line.trim()) continue;
            try {
                const result = JSON.parse(line);
                if (pendingResolve) {
                    const r = pendingResolve;
                    pendingResolve = null;
                    pendingReject = null;
                    r(result);
                }
            } catch (e) {
                // Non-JSON output (ANSI codes from ultralytics), just ignore
            }
        }
    });
    proc.stderr.on('data', (chunk) => {
        const text = chunk.toString().trim();
        if (text) console.log('[AI-WORKER]', text);
    });
    proc.on('exit', (code) => {
        console.log(`[AI-WORKER] Process exited (code ${code})`);
        proc = null;
        startupDone = false;
        if (pendingReject) {
            pendingReject(new Error('Worker process exited'));
            pendingResolve = null;
            pendingReject = null;
        }
    });
    startupDone = true;
    for (const cb of startupQueue) cb();
    startupQueue = [];
}

function stop() {
    if (proc) {
        proc.kill();
        proc = null;
    }
    startupDone = false;
    startupQueue = [];
    pendingResolve = null;
    pendingReject = null;
}

function predict(imageBase64) {
    return new Promise((resolve, reject) => {
        if (!proc) {
            reject(new Error('Worker not started'));
            return;
        }
        pendingResolve = resolve;
        pendingReject = reject;
        const msg = JSON.stringify({ image_base64: imageBase64 }) + '\n';
        proc.stdin.write(msg);
        setTimeout(() => {
            if (pendingReject) {
                const rej = pendingReject;
                pendingResolve = null;
                pendingReject = null;
                rej(new Error('Prediction timeout'));
            }
        }, 30000);
    });
}

function isAlive() {
    return proc !== null && !proc.killed;
}

module.exports = { start, stop, predict, isAlive };
