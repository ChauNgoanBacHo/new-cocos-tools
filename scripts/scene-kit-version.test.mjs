import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const handlers = new Map();
const source = fs.readFileSync('electron/handlers/sceneKit.ts', 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)(name => name === 'electron' ? { dialog: {}, ipcMain: { handle: (channel, callback) => handlers.set(channel, callback) } } : require(name), module, module.exports);
module.exports.registerSceneKitHandler();

function fixture(run) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scene-kit-version-'));
    return Promise.resolve().then(() => run(root)).finally(() => fs.rmSync(root, { recursive: true, force: true }));
}

function writeRequiredReelMeta(gameRoot) {
    const folder = path.join(gameRoot, 'data', 'prefabs', 'Table');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'SlotReelPrefab9691.prefab.meta'), JSON.stringify({ uuid: '846a1317-763f-48b7-a181-2431a4c17d8c' }));
}

test('Starter Kit resets only cloned 0.0.5 versions for Cocos scene and fire', async () => {
    for (const sourceType of ['scene', 'fire']) await fixture(async root => {
        const game = path.join(root, 'game');
        const sibling = path.join(root, 'sibling');
        fs.mkdirSync(game); fs.mkdirSync(sibling);
        writeRequiredReelMeta(game);
        const scene = path.join(game, `g9691L.${sourceType}`);
        const version = path.join(game, 'version.json');
        const document = { version: '0.0.5', notes: 'Node Tween 0.0.5', nested: { version: '0.0.5' } };
        fs.writeFileSync(scene, '[]');
        fs.writeFileSync(version, '\uFEFF' + JSON.stringify(document));
        fs.writeFileSync(version + '.meta', 'preserve meta');
        fs.writeFileSync(path.join(sibling, 'version.json'), JSON.stringify(document));
        const preview = await handlers.get('scene-kit:preview-boilerplate')(null, scene, '2,3,4,4,3,2', sourceType);
        assert.ok(preview.files.some(file => file.filePath === version));
        assert.equal(JSON.parse(fs.readFileSync(version, 'utf8').replace(/^\uFEFF/, '')).version, '0.0.5');
        const result = await handlers.get('scene-kit:create-boilerplate')(null, scene, '2,3,4,4,3,2', sourceType);
        assert.deepEqual(JSON.parse(fs.readFileSync(version, 'utf8')), { ...document, version: '0.0.1' });
        assert.ok(result.files.some(file => file.filePath === version && file.status === 'updated'));
        assert.equal(fs.readFileSync(version + '.meta', 'utf8'), 'preserve meta');
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(sibling, 'version.json'), 'utf8')), document);
        const saved = fs.readFileSync(version, 'utf8');
        await handlers.get('scene-kit:create-boilerplate')(null, scene, undefined, sourceType);
        assert.equal(fs.readFileSync(version, 'utf8'), saved);
    });
});

test('missing files and other versions are left untouched', async () => {
    for (const value of [undefined, '0.0.1', '0.0.6', '1.2.3']) await fixture(async root => {
        const scene = path.join(root, 'g9691L.scene');
        const version = path.join(root, 'version.json');
        fs.writeFileSync(scene, '[]');
        const content = JSON.stringify({ version: value, extra: true });
        writeRequiredReelMeta(root);
        if (value !== undefined) fs.writeFileSync(version, content);
        const result = await handlers.get('scene-kit:create-boilerplate')(null, scene);
        assert.ok(!result.files.some(file => file.filePath === version));
        if (value === undefined) assert.equal(fs.existsSync(version), false);
        else assert.equal(fs.readFileSync(version, 'utf8'), content);
    });
});

test('malformed version JSON fails before creating any scripts', async () => fixture(async root => {
    const scene = path.join(root, 'g9691L.scene');
    const version = path.join(root, 'version.json');
    fs.writeFileSync(scene, '[]');
    fs.writeFileSync(version, '{bad JSON');
    await assert.rejects(() => handlers.get('scene-kit:create-boilerplate')(null, scene), /Invalid JSON.*version.json/);
    assert.equal(fs.existsSync(path.join(root, 'scripts')), false);
    assert.equal(fs.readFileSync(version, 'utf8'), '{bad JSON');
}));

test('Big Win selection reaches preview and generation; switching keeps the script UUID', async () => {
    for (const sourceType of ['scene', 'fire']) await fixture(async root => {
        const scene = path.join(root, `g9691L.${sourceType}`);
        fs.writeFileSync(scene, '[]'); writeRequiredReelMeta(root);
        const target = path.join(root, 'scripts', 'Cutscene', 'WinEffectModule9691.ts');
        const create = mode => handlers.get('scene-kit:create-boilerplate')(null, scene, undefined, sourceType, mode);
        const preview = await handlers.get('scene-kit:preview-boilerplate')(null, scene, undefined, sourceType);
        assert.equal(preview.bigWinTemplate, 'step-by-step');
        assert.equal(fs.existsSync(target), false);
        const result = await create(undefined);
        assert.equal(result.bigWinTemplate, 'step-by-step');
        assert.ok(fs.readFileSync(target, 'utf8').includes('SKIP_CONFIG'));
        const meta = fs.readFileSync(target + '.meta', 'utf8');
        await create('skip-to-final');
        assert.ok(!fs.readFileSync(target, 'utf8').includes('SKIP_CONFIG'));
        assert.equal(fs.readFileSync(target + '.meta', 'utf8'), meta);
        const previous = fs.readFileSync(target, 'utf8');
        await assert.rejects(() => create('typo'), /Invalid Big Win template/);
        assert.equal(fs.readFileSync(target, 'utf8'), previous);
        await create('step-by-step');
        assert.ok(fs.readFileSync(target, 'utf8').includes('SKIP_CONFIG'));
        assert.equal(fs.readFileSync(target + '.meta', 'utf8'), meta);
    });
});
