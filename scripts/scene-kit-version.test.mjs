import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const handlers = new Map();
const source = fs.readFileSync('electron/handlers/sceneKit.ts', 'utf8') + '\nexport { compressUuid };';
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

test('Starter Kit binds sound and win amount subclasses without changing component properties or UUIDs', async () => {
    for (const [componentName, scriptFolder] of [['SlotSoundPlayerModule', 'Core'], ['WinAmountModule', 'Gui']])
    for (const sourceType of ['scene', 'fire']) for (const reservedLength of [null, 2, 5]) await fixture(async root => {
        const game = path.join(root, 'assets', 'cc-release-slot', 'game');
        const common = path.join(root, 'assets', 'cc-common', sourceType === 'fire' ? 'cc-slot-module' : 'cc30-slot-module', 'Core', 'SlotSound');
        fs.mkdirSync(game, { recursive: true });
        fs.mkdirSync(common, { recursive: true });
        writeRequiredReelMeta(game);
        const oldUuid = 'f4381fc6-9f24-4ff6-9471-f49a2e39fbf1';
        fs.writeFileSync(path.join(common, componentName + '.ts.meta'), JSON.stringify({ uuid: oldUuid }));
        const encode = uuid => reservedLength === null ? uuid : module.exports.compressUuid(uuid, reservedLength);
        const scene = path.join(game, `g9691L.${sourceType}`);
        const properties = componentName === 'WinAmountModule'
            ? { labelWinAmount: { __id__: 2 }, labelSubWinAmount: { __id__: 3 }, subWinFrameEffect: { __id__: 4 }, winFrameEffect: { __id__: 5 }, _id: 'win-amount-component' }
            : { musicList: [{ __uuid__: 'music-asset' }], sfxList: [{ __uuid__: 'effect-asset' }], userGestureNode: { __id__: 1 }, musicVolume: 0.5, sfxVolume: 1, sfxClickId: 'BTN_GENERAL', _id: 'existing-component' };
        fs.writeFileSync(scene, JSON.stringify([{ __type__: encode(oldUuid), ...properties }, { __type__: 'cc.Node', _name: 'SlotSoundPlayer' }]));
        const create = () => handlers.get('scene-kit:create-boilerplate')(null, scene, undefined, sourceType);
        await create();
        const script = path.join(game, 'scripts', scriptFolder, componentName + '9691.ts');
        const meta = fs.readFileSync(script + '.meta', 'utf8');
        const newUuid = JSON.parse(meta).uuid;
        const expected = [{ __type__: encode(newUuid), ...properties }, { __type__: 'cc.Node', _name: 'SlotSoundPlayer' }];
        assert.deepEqual(JSON.parse(fs.readFileSync(scene, 'utf8')), expected);
        await create();
        assert.equal(fs.readFileSync(script + '.meta', 'utf8'), meta);
        assert.deepEqual(JSON.parse(fs.readFileSync(scene, 'utf8')), expected);
    });
});

test('Starter Kit binds both spin button subclasses and preserves their scene refs', async () => {
    for (const sourceType of ['scene', 'fire']) for (const reservedLength of [null, 2, 5]) await fixture(async root => {
        const game = path.join(root, 'assets', 'cc-release-slot', 'game');
        const common = path.join(root, 'assets', 'cc-common', sourceType === 'fire' ? 'cc-slot-module' : 'cc30-slot-module', 'Gui');
        fs.mkdirSync(game, { recursive: true }); fs.mkdirSync(common, { recursive: true });
        writeRequiredReelMeta(game);
        const baseUuids = { SlotButtonNormal: 'f4381fc6-9f24-4ff6-9471-f49a2e39fbf1', SlotButtonSpine: '9af5336b-738e-4ca0-b133-7f9bdc063d4e' };
        const encode = uuid => reservedLength === null ? uuid : module.exports.compressUuid(uuid, reservedLength);
        for (const [name, uuid] of Object.entries(baseUuids)) fs.writeFileSync(path.join(common, name + '.ts.meta'), JSON.stringify({ uuid }));
        const scene = path.join(game, `g9691L.${sourceType}`);
        const document = [
            { __type__: encode(baseUuids.SlotButtonNormal), display: { __id__: 3 }, holdTime: 0.5, holdToAutoSpin: true, _id: 'normal' },
            { __type__: encode(baseUuids.SlotButtonNormal), display: { __id__: 4 }, holdTime: 1, _id: 'free' },
            { __type__: encode(baseUuids.SlotButtonSpine), arrow: { __id__: 5 }, spineBtnSpin: { __id__: 6 }, spineHover: { __id__: 7 }, _id: 'spine' },
            { __type__: 'cc.Node', _name: 'Display' },
        ];
        fs.writeFileSync(scene, JSON.stringify(document));
        const create = () => handlers.get('scene-kit:create-boilerplate')(null, scene, undefined, sourceType);
        await create();
        const metas = Object.fromEntries(Object.keys(baseUuids).map(name => [name, fs.readFileSync(path.join(game, 'scripts', 'Gui', name + '9691.ts.meta'), 'utf8')]));
        const expected = document.map(component => {
            const name = Object.keys(baseUuids).find(name => component.__type__ === encode(baseUuids[name]));
            return name ? { ...component, __type__: encode(JSON.parse(metas[name]).uuid) } : component;
        });
        assert.deepEqual(JSON.parse(fs.readFileSync(scene, 'utf8')), expected);
        await create();
        assert.deepEqual(JSON.parse(fs.readFileSync(scene, 'utf8')), expected);
        for (const name of Object.keys(baseUuids)) assert.equal(fs.readFileSync(path.join(game, 'scripts', 'Gui', name + '9691.ts.meta'), 'utf8'), metas[name]);
    });
});

test('alphanumeric clone IDs preserve their prefix and leading zeros', async () => {
    assert.equal(module.exports.extractGameIdFromScenePath('/game/g9728L.scene'), '9728');
    assert.equal(module.exports.extractGameIdFromScenePath('/game/g00013.scene'), '00013');
    for (const sourceType of ['scene', 'fire']) await fixture(async root => {
        const game = path.join(root, 'assets', 'cc-release-slot', 'cc-werebeast-gss00013');
        const table = path.join(game, 'data', 'prefabs', 'Table');
        const modes = path.join(game, 'data', 'prefabs', 'GameMode');
        const common = path.join(root, 'assets', 'cc-common', sourceType === 'fire' ? 'cc-slot-module' : 'cc30-slot-module');
        for (const folder of [table, modes, common]) fs.mkdirSync(folder, { recursive: true });
        const scene = path.join(game, `gGss00013.${sourceType}`);
        fs.writeFileSync(scene, '[]');
        const reel = path.join(table, 'SlotReelPrefabGss00013.prefab');
        const symbol = path.join(table, 'SymbolPrefabGss00013.prefab');
        const reelUuid = '846a1317-763f-48b7-a181-2431a4c17d8c';
        const baseUuid = '5b88a60c-a70a-4607-a4b7-50b681472eb6';
        for (const name of ['SlotReelModule', 'SlotSymbolModule']) {
            fs.writeFileSync(path.join(common, name + '.ts.meta'), JSON.stringify({ uuid: baseUuid }));
        }
        for (const file of [reel, symbol]) fs.writeFileSync(file, JSON.stringify([{ __type__: baseUuid }]));
        fs.writeFileSync(reel + '.meta', JSON.stringify({ uuid: reelUuid }));
        for (const name of ['MainGamePrefab', 'FreeGamePrefab']) {
            fs.writeFileSync(path.join(modes, name + '.prefab'), JSON.stringify([{ reelPrefab: { __uuid__: 'old', __expectedType__: 'cc.Prefab' } }]));
        }
        const preview = await handlers.get('scene-kit:preview-boilerplate')(null, scene, undefined, sourceType);
        assert.equal(preview.gameId, 'Gss00013');
        assert.ok(preview.patches.some(patch => patch.filePath === reel + '.meta' && patch.status === 'exists'));
        await handlers.get('scene-kit:create-boilerplate')(null, scene, undefined, sourceType);
        for (const [file, name] of [[reel, 'SlotReelModule'], [symbol, 'SlotSymbolModule']]) {
            const meta = JSON.parse(fs.readFileSync(path.join(game, 'scripts', 'Table', name + 'Gss00013.ts.meta'), 'utf8'));
            assert.equal(JSON.parse(fs.readFileSync(file, 'utf8'))[0].__type__, meta.uuid);
        }
        for (const name of ['MainGamePrefab', 'FreeGamePrefab']) {
            assert.equal(JSON.parse(fs.readFileSync(path.join(modes, name + '.prefab'), 'utf8'))[0].reelPrefab.__uuid__, reelUuid);
        }
        assert.equal(fs.existsSync(path.join(game, 'scripts', 'Core', 'GameConfig00013.ts')), false);
        const config = fs.readFileSync(path.join(game, 'scripts', 'Core', 'GameConfigGss00013.ts'), 'utf8');
        assert.ok(config.includes('class GameConfigGss00013'));
        assert.ok(config.includes('public GAME_ID = "gss00013"'));
        assert.ok(config.includes('public JP_PREFIX_EVENT = "gss00013_"'));
        const configPath = path.join(game, 'scripts', 'Core', 'GameConfigGss00013.ts');
        fs.writeFileSync(configPath, config.replace('"gss00013"', '"Gss00013"').replace('"gss00013_"', '"Gss00013_"'));
        await handlers.get('scene-kit:create-boilerplate')(null, scene, undefined, sourceType);
        const updated = fs.readFileSync(configPath, 'utf8');
        assert.ok(updated.includes('public GAME_ID = "gss00013"'));
        assert.ok(updated.includes('public JP_PREFIX_EVENT = "gss00013_"'));
    });
});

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

test('Win Amount mode selects normal or sub-win and retains the existing script UUID', async () => {
    for (const type of ['scene', 'fire']) await fixture(async root => {
        const scene = path.join(root, `g9691L.${type}`);
        fs.writeFileSync(scene, '[]'); writeRequiredReelMeta(root);
        const target = path.join(root, 'scripts', 'Gui', 'WinAmountModule9691.ts');
        const create = mode => handlers.get('scene-kit:create-boilerplate')(null, scene, undefined, type, undefined, mode);
        await create('normal');
        const normal = fs.readFileSync(target, 'utf8');
        assert.ok(normal.includes('UI_WINAMOUNT_ANIM'));
        assert.ok(normal.includes('this.moneyTween.runNumber(this.labelWinAmount.node, time, winAmount'));
        assert.ok(!normal.includes('labelSubWinAmount'));
        assert.equal(ts.createSourceFile('win.ts', normal, ts.ScriptTarget.Latest).parseDiagnostics.length, 0);
        const meta = fs.readFileSync(target + '.meta', 'utf8');
        await create('sub-win');
        assert.ok(fs.readFileSync(target, 'utf8').includes('labelSubWinAmount'));
        assert.equal(fs.readFileSync(target + '.meta', 'utf8'), meta);
        await assert.rejects(() => create('invalid'), /Invalid Win Amount template/);
    });
});

test('spin button arrow selection generates both variants while preserving UUID', async () => {
    for (const type of ['scene', 'fire']) await fixture(async root => {
        const scene = path.join(root, `g9691L.${type}`);
        fs.writeFileSync(scene, '[]'); writeRequiredReelMeta(root);
        const target = path.join(root, 'scripts', 'Gui', 'SlotButtonSpine9691.ts');
        const create = mode => handlers.get('scene-kit:create-boilerplate')(null, scene, undefined, type, undefined, undefined, mode);
        await create('without-arrow');
        const plain = fs.readFileSync(target, 'utf8');
        assert.ok(!/arrow|rotateIcon/i.test(plain));
        assert.ok(plain.includes('PLAY_HOLD_ANIM')); assert.ok(plain.includes('CANCEL_HOLD_ANIM'));
        assert.equal(ts.createSourceFile('spin.ts', plain, ts.ScriptTarget.Latest).parseDiagnostics.length, 0);
        const meta = fs.readFileSync(target + '.meta', 'utf8');
        await create('with-arrow');
        assert.ok(fs.readFileSync(target, 'utf8').includes('rotateIcon'));
        assert.equal(fs.readFileSync(target + '.meta', 'utf8'), meta);
        await assert.rejects(() => create('invalid'), /Invalid spin button template/);
    });
});

test('near-win binds the supplied UUID in scene and game prefabs and patches existing config', async () => {
    for (const reservedLength of [null, 2, 5]) await fixture(async root => {
        const scene = path.join(root, 'g9691L.scene');
        writeRequiredReelMeta(root);
        const modes = path.join(root, 'data', 'prefabs', 'GameMode');
        fs.mkdirSync(modes, { recursive: true });
        const targets = [scene, ...['MainGamePrefab', 'FreeGamePrefab'].map(name => path.join(modes, name + '.prefab'))];
        const encode = uuid => reservedLength === null ? uuid : module.exports.compressUuid(uuid, reservedLength);
        const props = { nearWinEffect: { __id__: 1 }, useSpine: false, animationName: 'nearwin', soundNearWinId: 'SFX_NEARWIN', _id: 'nearwin' };
        for (const target of targets) fs.writeFileSync(target, JSON.stringify([{ __type__: encode('90406fdb-a928-4f78-9675-8dc1a44fec3f'), ...props }]));
        const configPath = path.join(root, 'scripts', 'Table', 'TableModuleConfig9691.ts');
        fs.mkdirSync(path.dirname(configPath), { recursive: true });
        fs.writeFileSync(configPath, 'export class TableModuleConfig9691 extends TableModuleConfig {\n public NEAR_WIN_STEP: number = 42;\n}');
        const create = () => handlers.get('scene-kit:create-boilerplate')(null, scene);
        await create();
        const script = path.join(root, 'scripts', 'Table', 'SlotTableNearWinModule9691.ts');
        const meta = fs.readFileSync(script + '.meta', 'utf8');
        const uuid = JSON.parse(meta).uuid;
        for (const target of targets) assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')), [{ __type__: encode(uuid), ...props }]);
        const config = fs.readFileSync(configPath, 'utf8');
        assert.ok(config.includes('NEAR_WIN_STEP: number = 42;'));
        assert.ok(config.includes('NEAR_WIN_START_DELAY: number = GameConstant9691.NEAR_WIN_START_DELAY;'));
        await create();
        assert.equal(fs.readFileSync(script + '.meta', 'utf8'), meta);
        assert.equal(fs.readFileSync(configPath, 'utf8'), config);
        for (const target of targets) assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')), [{ __type__: encode(uuid), ...props }]);
    });
});

test('near-win support binds table config and table state emitter in a disconnected scene', async () => fixture(async root => {
    const game = path.join(root, 'assets', 'cc-release-slot', 'game');
    const common = path.join(root, 'assets', 'cc-common', 'cc30-slot-module');
    fs.mkdirSync(game, { recursive: true }); fs.mkdirSync(common, { recursive: true });
    writeRequiredReelMeta(game);
    const ids = { TableModuleConfig: 'f4381fc6-9f24-4ff6-9471-f49a2e39fbf1', SlotTableModule: '9af5336b-738e-4ca0-b133-7f9bdc063d4e' };
    for (const [name, uuid] of Object.entries(ids)) fs.writeFileSync(path.join(common, name + '.ts.meta'), JSON.stringify({ uuid }));
    const scene = path.join(game, 'g9691L.scene');
    fs.writeFileSync(scene, JSON.stringify(Object.values(ids).map(uuid => ({ __type__: module.exports.compressUuid(uuid, 2), node: { __id__: 2 } }))));
    await handlers.get('scene-kit:create-boilerplate')(null, scene);
    const result = JSON.parse(fs.readFileSync(scene, 'utf8'));
    for (const [index, name] of Object.keys(ids).entries()) {
        const meta = JSON.parse(fs.readFileSync(path.join(game, 'scripts', 'Table', name + '9691.ts.meta'), 'utf8'));
        assert.equal(result[index].__type__, module.exports.compressUuid(meta.uuid, 2));
        assert.deepEqual(result[index].node, { __id__: 2 });
    }
}));
