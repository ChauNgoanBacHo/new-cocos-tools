'use strict';

const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const inside = (root, file) => {
    const relative = path.relative(root, file);
    return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
};

async function scan(options) {
    const projectRequire = createRequire(path.join(options.project, 'package.json'));
    const issues = [];
    const failures = [];
    const addTs = (ts, diagnostic) => {
        const file = diagnostic.file?.fileName;
        if (file && !inside(options.source, path.resolve(file))) return;
        const position = file && diagnostic.start !== undefined ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start) : null;
        issues.push({ source: 'TypeScript', file: file || '', line: position ? position.line + 1 : null, column: position ? position.character + 1 : null, severity: diagnostic.category === ts.DiagnosticCategory.Error ? 'error' : 'warning', rule: `TS${diagnostic.code}`, message: ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n') });
    };
    if (options.typescript) {
        try {
            const ts = projectRequire('typescript');
            const configPath = path.join(options.project, 'tsconfig.json');
            const config = ts.readConfigFile(configPath, ts.sys.readFile);
            if (config.error) addTs(ts, config.error);
            else {
                // Keep project files/extends (Cocos/eno declarations), narrow only the checked entrypoints.
                const json = { ...config.config, include: [options.source.replace(/\\/g, '/') + '/**/*.ts', 'temp/declarations/**/*.d.ts'], exclude: ['**/node_modules/**', '**/library/**', '**/build/**'] };
                const parsed = ts.parseJsonConfigFileContent(json, ts.sys, options.project, { noEmit: true, incremental: false, composite: false, skipLibCheck: true, noUnusedLocals: false, noUnusedParameters: false }, configPath);
                parsed.errors.forEach(error => addTs(ts, error));
                const program = ts.createProgram(parsed.fileNames, parsed.options);
                ts.getPreEmitDiagnostics(program).forEach(error => addTs(ts, error));
            }
        } catch (error) { failures.push(`TypeScript: ${error.message}. Install typescript in the Cocos project if missing.`); }
    }
    if (options.eslint) {
        try {
            const { ESLint } = projectRequire('eslint');
            const eslint = new ESLint({ cwd: options.project, fix: false, cache: false, errorOnUnmatchedPattern: false });
            const pattern = options.source.replace(/\\/g, '/') + '/**/*.{ts,tsx,js,jsx}';
            const results = await eslint.lintFiles([pattern]);
            for (const result of results) {
                if (!inside(options.source, result.filePath)) continue;
                for (const message of result.messages) issues.push({ source: 'ESLint', file: result.filePath, line: message.line || null, column: message.column || null, severity: message.severity === 2 ? 'error' : 'warning', rule: message.ruleId || 'parse', message: message.message });
            }
        } catch (error) { failures.push(`ESLint: ${error.message}. Use the project's ESLint config and dependencies; no autofix is run.`); }
    }
    return { issues, failures, errors: issues.filter(issue => issue.severity === 'error').length, warnings: issues.filter(issue => issue.severity === 'warning').length };
}

if (require.main === module) {
    const options = JSON.parse(process.argv[2]);
    let stopped = false;
    let running = false;
    let pending = false;
    let timer;
    let watcher;
    const send = value => { if (!stopped && process.connected) process.send(value); };
    const stop = () => {
        stopped = true;
        clearTimeout(timer);
        watcher?.close();
        process.exit(0);
    };
    process.on('disconnect', stop);
    process.on('SIGTERM', stop);
    const run = async () => {
        if (stopped) return;
        if (running) { pending = true; return; }
        running = true;
        send({ type: 'checking' });
        const result = await scan(options);
        send({ type: 'result', ...result });
        running = false;
        if (!options.watch) { process.disconnect(); return; }
        if (pending) { pending = false; void run(); }
    };
    if (options.watch) {
        try {
            watcher = fs.watch(options.source, { recursive: true }, (_event, name) => {
                // Scene, prefab and meta saves must not trigger code checks.
                if (!name || !/\.(?:tsx?|jsx?)$/i.test(String(name)) || /(?:^|[\\/])(?:node_modules|library|build|\.git)(?:[\\/]|$)/.test(String(name))) return;
                clearTimeout(timer);
                timer = setTimeout(() => void run(), 600);
            });
            watcher.on('error', error => { send({ type: 'fatal', message: error.message }); stop(); });
        } catch (error) { send({ type: 'fatal', message: error.message }); stop(); }
    }
    const [major, minor] = process.versions.node.split('.').map(Number);
    if (major < 18 || (major === 18 && minor < 18)) {
        send({ type: 'fatal', message: 'Use Node.js 18.18 or newer (Node 22 recommended) for ESLint 9.' });
        process.disconnect();
    } else void run().catch(error => { send({ type: 'fatal', message: error.message }); process.disconnect(); });
}

module.exports = { scan, inside };
