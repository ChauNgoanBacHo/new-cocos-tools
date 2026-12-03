import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { methods } = require('../cocos-extensions/slot-utilities/main.js');
const checker = require('../cocos-extensions/slot-utilities/checker.js');

test('folder dropdown uses Asset Database directories instead of the generic asset picker', async () => {
    globalThis.Editor = { Message: { async request(channel, method, options) {
        if (channel === 'scene' && method === 'query-scene-mode') return 'scene';
        if (channel === 'scene' && method === 'query-current-scene') return 'scene-uuid';
        if (method === 'query-asset-info') return { url: 'db://assets/game/g9876L.scene' };
        assert.equal(channel, 'asset-db');
        assert.equal(method, 'query-assets');
        assert.equal(options.importer, 'directory');
        assert.equal(options.pattern, 'db://assets/game/**');
        return [
            { uuid: 'b', url: 'db://assets/game/UI', isDirectory: true },
            { uuid: 'a', url: 'db://assets/game/Images', isDirectory: true },
            { uuid: 'file', url: 'db://assets/game/image.png', isDirectory: false },
            { uuid: 'internal', url: 'db://internal/folder', isDirectory: true },
            { uuid: 'readonly', url: 'db://assets/readonly', isDirectory: true, readonly: true },
            { uuid: 'othergame', url: 'db://assets/game-other/UI', isDirectory: true },
        ];
    } } };
    assert.deepEqual(await methods.listImageFolders(), { root: 'db://assets/game', folders: [
        { uuid: 'a', url: 'db://assets/game/Images' },
        { uuid: 'b', url: 'db://assets/game/UI' },
    ] });
    const panel = fs.readFileSync(new URL('../cocos-extensions/slot-utilities/folder-panel.js', import.meta.url), 'utf8');
    assert.ok(panel.includes('<ui-select id="folder"'));
    assert.ok(panel.includes('<ui-input id="search"'));
    assert.ok(!panel.includes('<ui-asset'));
    assert.ok(!panel.includes('Use Selection'));
    Editor.Message.request = async (_, method) => method === 'query-scene-mode' ? 'scene' : '';
    await assert.rejects(methods.listImageFolders(), /save the target game scene/);
});

test('AutoAtlas creates only in direct children with importer defaults and preserves existing atlases', async () => {
    const root = 'db://assets/game/data/9670_UI_EN';
    const children = ['Buttons', 'Existing', 'Fail'].map(name => ({ url: `${root}/${name}`, isDirectory: true }));
    const made = new Map();
    const creates = [];
    globalThis.Editor = { Message: { async request(channel, method, value, content, options) {
        assert.equal(channel, 'asset-db');
        if (method === 'query-asset-info') return value === root ? { isDirectory: true } : null;
        if (method === 'query-assets' && value.importer === 'directory') {
            assert.equal(value.pattern, root + '/*');
            return [...children, { url: root + '/Buttons/Nested', isDirectory: true }, { url: root + '-other/Outside', isDirectory: true }];
        }
        if (method === 'query-assets') {
            assert.equal(value.importer, 'auto-atlas');
            if (value.pattern === root + '/Existing/*') return [{ url: root + '/Existing/custom-name.pac' }];
            return [...made.values()].filter(asset => value.pattern === asset.url.slice(0, asset.url.lastIndexOf('/')) + '/*');
        }
        if (method === 'create-asset') {
            if (value.includes('/Fail/')) throw new Error('Importer failed');
            assert.deepEqual(JSON.parse(content), { __type__: 'cc.SpriteAtlas' });
            assert.deepEqual(options, { overwrite: false });
            creates.push(value);
            const asset = { uuid: 'atlas-id', url: value };
            made.set(value, asset);
            return asset;
        }
        if (method === 'query-asset-meta') return { importer: 'auto-atlas' };
        throw new Error(`Unexpected message ${method}`);
    } } };
    const result = await methods.createAutoAtlases(root);
    assert.equal(result.childFolders, 3);
    assert.deepEqual(result.created, [root + '/Buttons/auto-atlas.pac']);
    assert.deepEqual(result.skipped, [root + '/Existing/custom-name.pac']);
    assert.equal(result.errors.length, 1);
    await methods.createAutoAtlases(root);
    assert.equal(creates.length, 1);
    await assert.rejects(methods.createAutoAtlases('db://assets'), /subfolder/);
});

test('menu actions have no slash that Creator could interpret as a submenu', () => {
    const manifest = require('../cocos-extensions/slot-utilities/package.json');
    for (const item of manifest.contributions.menu) assert.ok(!item.label.includes('/'));
    assert.ok(manifest.contributions.menu.some(item => item.label === 'Start TS + ESLint' && item.message === 'start-current-scene'));
    assert.ok(manifest.contributions.menu.some(item => item.label === 'Stop TS + ESLint' && item.message === 'stop-checks'));
});

test('folder picker resolves project directories and rejects assets root and outside folders', async () => {
    const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'slot-folder-')));
    const folder = path.join(temp, 'assets', 'game', 'UI');
    fs.mkdirSync(folder, { recursive: true });
    try {
        globalThis.Editor = { Project: { path: temp }, Message: { async request(channel, method, url) {
            assert.equal(channel, 'asset-db');
            assert.equal(method, 'query-asset-info');
            assert.equal(url, 'db://assets/game/UI');
            return { isDirectory: true };
        } } };
        assert.equal(await methods.resolveImageFolder(folder), 'db://assets/game/UI');
        await assert.rejects(methods.resolveImageFolder(temp), /image subfolder/);
        await assert.rejects(methods.resolveImageFolder(path.join(temp, 'assets')), /image subfolder/);
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});

test('menu Start derives scripts from the saved active scene without opening a panel', async () => {
    const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'slot-menu-')));
    const game = path.join(temp, 'assets', 'game');
    fs.mkdirSync(path.join(game, 'scripts'), { recursive: true });
    const start = checker.start;
    let options;
    checker.start = input => { options = input; return { running: true }; };
    try {
        globalThis.Editor = { Project: { path: temp }, Message: { async request(channel, method, arg) {
            if (method === 'query-scene-mode') return 'scene';
            if (method === 'query-current-scene') return 'scene-uuid';
            if (method === 'query-asset-info') {
                if (arg === 'scene-uuid') return { url: 'db://assets/game/g9876L.scene', file: path.join(game, 'g9876L.scene') };
                if (arg === 'db://assets/game/scripts') return { isDirectory: true, file: path.join(game, 'scripts') };
            }
            throw new Error(`Unexpected message: ${channel}:${method}`);
        } } };
        await methods.startCurrentScene();
        assert.equal(options.source, path.join(game, 'scripts'));
        assert.equal(options.watch, true);
        assert.equal(options.typescript, true);
        assert.equal(options.eslint, true);
        Editor.Message.request = async (_, method) => method === 'query-scene-mode' ? 'scene' : '';
        await assert.rejects(methods.startCurrentScene(), /save a scene/);
    } finally { checker.start = start; fs.rmSync(temp, { recursive: true, force: true }); }
});

test('disconnect requeries nested roots, detects failures, does not save scene', async () => {
    let roots = [{ uuid: 'outer', name: 'Outer' }, { uuid: 'inner', name: 'Inner' }];
    const calls = [];
    globalThis.Editor = { Message: { async request(channel, method, arg, removeNested) {
        calls.push(method);
        if (method === 'query-scene-mode') return 'scene';
        if (method === 'execute-scene-script') return { scene: 'scene-id', roots };
        if (method === 'unlink-prefab') {
            assert.equal(channel, 'scene');
            assert.equal(typeof arg, 'string');
            assert.equal(removeNested, false);
            roots = roots.filter(root => root.uuid !== arg);
        }
    } } };
    const result = await methods.disconnect();
    assert.equal(result.disconnected, 2);
    assert.equal(result.remaining, 0);
    assert.ok(!calls.includes('save-scene'));
    Editor.Message.request = async (_, method) => method === 'query-scene-mode' ? 'prefab' : null;
    await assert.rejects(methods.disconnect(), /Prefab Mode/);
});

test('stops on the first unverified unlink instead of continuing through the scene', async () => {
    let calls = 0;
    globalThis.Editor = { Message: { async request(_, method) {
        if (method === 'query-scene-mode') return 'scene';
        if (method === 'execute-scene-script') return { scene: 'scene-id', roots: [{ uuid: 'one', name: 'One' }, { uuid: 'two', name: 'Two' }] };
        if (method === 'unlink-prefab') calls++;
    } } };
    const result = await methods.disconnect();
    assert.equal(calls, 1);
    assert.equal(result.disconnected, 0);
    assert.equal(result.remaining, 2);
    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0], /Stopped/);
});

test('folder-scoped conversion preserves UUID/submeta, backs up and restores failures', async () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cocos-scene-tools-'));
    try {
        const url = 'db://assets/game/UI';
        const original = { uuid: 'image', importer: 'image', subMetas: { texture: { importer: 'texture', uuid: 'texture-id' } }, userData: { type: 'texture', fixAlphaTransparencyArtifacts: true, keep: 42 } };
        let meta = structuredClone(original);
        let fail = false;
        globalThis.Editor = { Project: { path: temp }, Message: { async request(_, method, id, value) {
            if (method === 'query-asset-info') return { isDirectory: true, url };
            if (method === 'query-assets') {
                assert.equal(id.pattern, url + '/**/*');
                return [{ importer: 'image', uuid: 'image', url: url + '/A.png' }, { importer: 'image', uuid: 'outside', url: 'db://assets/other/B.png' }];
            }
            assert.equal(id, 'image');
            if (method === 'query-asset-meta') return structuredClone(meta);
            if (method === 'save-asset-meta') meta = JSON.parse(value);
            if (method === 'reimport-asset') {
                if (fail) { fail = false; throw new Error('Importer failed'); }
                if (meta.userData.type === 'sprite-frame' && meta.userData.redirect?.startsWith('image@')) {
                    if (!Object.values(meta.subMetas).some(sub => sub.importer === 'sprite-frame')) {
                        meta.subMetas.frame = { importer: 'sprite-frame', uuid: 'image@f9941' };
                    }
                    // Real 3.x metas can keep their original import default while redirect is SpriteFrame.
                    meta.userData.type = 'texture';
                }
            }
        } } };
        await assert.rejects(methods.convertImages('db://assets'), /subfolder/);
        await assert.rejects(methods.convertImages(url + '/../other'), /subfolder/);
        const result = await methods.convertImages(url);
        assert.equal(result.converted, 1);
        assert.equal(result.totalImages, 1);
        assert.equal(result.errors.length, 0);
        assert.equal(meta.userData.redirect, 'image@f9941');
        assert.equal(meta.userData.type, 'texture');
        assert.equal(meta.userData.fixAlphaTransparencyArtifacts, false);
        assert.equal(meta.userData.keep, 42);
        assert.equal(meta.subMetas.texture.uuid, 'texture-id');
        assert.deepEqual(JSON.parse(fs.readFileSync(result.backup))[0].meta, original);
        assert.equal((await methods.convertImages(url)).unchanged, 1);
        meta.subMetas.frame.uuid = 'image@existing-frame';
        meta.userData.redirect = 'image@6c48a';
        meta.userData.fixAlphaTransparencyArtifacts = true;
        const reused = await methods.convertImages(url);
        assert.equal(reused.errors.length, 0);
        assert.equal(reused.converted, 1);
        assert.equal(meta.userData.redirect, 'image@existing-frame');
        assert.equal(meta.subMetas.frame.uuid, 'image@existing-frame');
        meta = structuredClone(original); fail = true;
        const failed = await methods.convertImages(url);
        assert.equal(failed.errors.length, 1);
        assert.deepEqual(meta, original);
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});
