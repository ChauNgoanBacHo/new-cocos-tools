import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { scan } = require('../cocos-extensions/slot-utilities/check-worker.js');
const checker = require('../cocos-extensions/slot-utilities/checker.js');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(predicate) {
    for (let i = 0; i < 200; i++) { if (predicate()) return; await sleep(100); }
    throw new Error('Timed out waiting for checker');
}

test('TS/ESLint diagnostics are read-only; watch stops without restarting on saves', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'slot-checker-'));
    const source = path.join(root, 'assets', 'scripts');
    fs.mkdirSync(source, { recursive: true });
    fs.symlinkSync(path.resolve('node_modules'), path.join(root, 'node_modules'), 'junction');
    fs.writeFileSync(path.join(root, 'package.json'), '{}');
    fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'es2022', module: 'esnext', moduleResolution: 'bundler', types: [] } }));
    fs.writeFileSync(path.join(root, 'eslint.config.cjs'), "module.exports = [{files:['**/*.js'],rules:{'no-debugger':'error'}}];");
    const file = path.join(source, 'test.ts');
    fs.writeFileSync(file, "const value: number = 'wrong';");
    fs.writeFileSync(path.join(source, 'test.js'), 'debugger;');
    const options = { project: root, source, typescript: true, eslint: true, nodePath: process.execPath };
    try {
        const report = await scan(options);
        assert.deepEqual(report.failures, []);
        assert.ok(report.issues.some(issue => issue.source === 'TypeScript' && issue.rule === 'TS2322' && issue.line === 1));
        assert.ok(report.issues.some(issue => issue.source === 'ESLint' && issue.rule === 'no-debugger'));
        assert.equal(fs.readFileSync(file, 'utf8'), "const value: number = 'wrong';");
        assert.equal(checker.status().running, false);
        checker.start({ ...options, watch: true });
        await waitFor(() => checker.status().running && !checker.status().checking);
        const beforeScene = checker.status().revision;
        fs.writeFileSync(path.join(source, 'g9876L.scene'), '[]');
        await sleep(1100);
        assert.equal(checker.status().revision, beforeScene);
        fs.writeFileSync(file, 'const value: number = 5;');
        await waitFor(() => checker.status().revision > beforeScene && !checker.status().checking);
        assert.ok(!checker.status().issues.some(issue => issue.rule === 'TS2322'));
        checker.stop();
        const stopped = checker.status().revision;
        fs.writeFileSync(file, "const value: number = 'wrong again';");
        await sleep(1200);
        assert.equal(checker.status().running, false);
        assert.equal(checker.status().revision, stopped);
        checker.start({ ...options, watch: false });
        await waitFor(() => !checker.status().running);
        assert.ok(checker.status().issues.some(issue => issue.rule === 'TS2322'));
        checker.start({ ...options, watch: true });
        checker.stop();
        const cancelled = checker.status().revision;
        fs.writeFileSync(file, 'const value: number = 99;');
        await sleep(1100);
        assert.equal(checker.status().revision, cancelled);
        assert.equal(checker.status().running, false);
    } finally {
        checker.stop();
        fs.rmSync(root, { recursive: true, force: true });
    }
});
