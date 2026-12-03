import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = fs.readFileSync('electron/handlers/sceneKit.ts', 'utf8') + '\nexport { createSlotSoundPlayerModuleTemplate };';
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)(name => name === 'electron' ? { dialog: {}, ipcMain: { handle() {} } } : require(name), module, module.exports);
const generate = module.exports.createSlotSoundPlayerModuleTemplate;

test('Cocos 3.x sound template uses Unified Sound and dynamic game IDs', () => {
    for (const gameId of ['9676', '9728']) {
        const content = generate(gameId, 'scene');
        assert.ok(content.includes(`@ccclass('SlotSoundPlayerModule${gameId}')`));
        assert.ok(content.includes(`export class SlotSoundPlayerModule${gameId}`));
        assert.ok(content.includes('protected preferUnifiedSound = true;'));
        assert.ok(content.includes('config.bgmVolume = 1;'));
        assert.ok(content.includes('config.sfxVolume = 1;'));
        assert.ok(content.includes('return createUnifiedSound(config, deps);'));
        assert.ok(content.includes("from '../../../../cc-common/cc-sound-lib-v2'"));
        assert.ok(content.includes('/cc30-slot-module/Core/SlotSound/UnifiedSoundBackendModule'));
        assert.ok(!content.includes('resumeContext'));
        assert.equal(ts.createSourceFile('Sound.ts', content, ts.ScriptTarget.Latest).parseDiagnostics.length, 0);
    }
});

test('Cocos 2.x retains its existing backend and import conventions', () => {
    const content = generate('9647', 'fire');
    assert.ok(content.includes('cc-slot-module/SlotModuleExport'));
    assert.ok(content.includes('resumeContext'));
    assert.ok(!content.includes('UnifiedSoundBackendModule'));
    assert.equal(ts.createSourceFile('Sound.ts', content, ts.ScriptTarget.Latest).parseDiagnostics.length, 0);
});
