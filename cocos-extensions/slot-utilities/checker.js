'use strict';

const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
let child = null;
let generation = 0;
let revision = 0;
let state = { running: false, watch: false, checking: false, issues: [], failures: [], errors: 0, warnings: 0 };
const update = patch => { state = { ...state, ...patch }; revision++; };

function stop() {
    generation++;
    const previous = child;
    child = null;
    if (previous) {
        previous.removeAllListeners('message');
        previous.kill();
        const timer = setTimeout(() => { if (previous.exitCode === null) previous.kill('SIGKILL'); }, 1500);
        timer.unref();
        previous.once('exit', () => clearTimeout(timer));
    }
    update({ running: false, watch: false, checking: false });
    return status();
}

function status() { return { ...state, revision }; }

function findNode(value) {
    if (value?.trim()) return value.trim();
    const candidates = process.platform === 'win32' ? [] : ['/opt/homebrew/bin/node', '/usr/local/bin/node', '/usr/bin/node'];
    return candidates.find(file => fs.existsSync(file)) || 'node';
}

function start(options) {
    if (!options.typescript && !options.eslint) throw new Error('Choose TypeScript or ESLint.');
    stop();
    const current = generation;
    update({ running: true, watch: Boolean(options.watch), checking: true, issues: [], failures: [], errors: 0, warnings: 0 });
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const worker = fork(path.join(__dirname, 'check-worker.js'), [JSON.stringify(options)], { execPath: findNode(options.nodePath), execArgv: [], cwd: options.project, env, silent: true });
    child = worker;
    let stderr = '';
    worker.stderr.on('data', data => { stderr = (stderr + data.toString()).slice(-8000); });
    worker.stdout.on('data', () => {});
    worker.on('message', message => {
        if (current !== generation || child !== worker) return;
        if (message.type === 'checking') update({ checking: true });
        if (message.type === 'result') {
            update({ checking: false, issues: message.issues, failures: message.failures, errors: message.errors, warnings: message.warnings });
            console.log(`[Slot Utilities] TS/ESLint: ${message.errors} errors, ${message.warnings} warnings.`);
            for (const issue of message.issues.slice(0, 200)) {
                const log = issue.severity === 'error' ? console.error : console.warn;
                log(`[Slot Utilities] ${issue.file || 'Project config'}${issue.line ? `:${issue.line}:${issue.column || 1}` : ''} ${issue.source} ${issue.rule}: ${issue.message}`);
            }
            if (message.issues.length > 200) console.warn('[Slot Utilities] More than 200 issues; showing the first 200. Fix these and recheck.');
            for (const failure of message.failures) console.error(`[Slot Utilities] ${failure}`);
        }
        if (message.type === 'fatal') {
            update({ checking: false, failures: [message.message] });
            console.error(`[Slot Utilities] ${message.message}`);
        }
    });
    worker.on('error', error => {
        if (current === generation) {
            const message = `Cannot start Node: ${error.message}. Install Node.js 22 and make node available in Creator's PATH (/opt/homebrew/bin/node and /usr/local/bin/node are also detected).`;
            update({ running: false, checking: false, watch: false, failures: [message] });
            console.error(`[Slot Utilities] ${message}`);
        }
    });
    worker.on('exit', code => {
        if (current !== generation) return;
        child = null;
        update({ running: false, checking: false, watch: false, ...(code && stderr ? { failures: [...state.failures, stderr] } : {}) });
    });
    return status();
}

module.exports = { start, stop, status };
