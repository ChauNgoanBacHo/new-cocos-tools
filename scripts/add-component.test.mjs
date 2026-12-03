import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const modules = new Map();
function load(file) {
    file = path.resolve(file);
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} };
    modules.set(file, module);
    const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    new Function('require', 'module', 'exports', source)((name) => {
        if (name === 'electron') return { ipcMain: { handle() {} }, dialog: {} };
        return name.startsWith('.') ? load(path.resolve(path.dirname(file), `${name}.ts`)) : require(name);
    }, module, module.exports);
    return module.exports;
}
const { addSuperTurbo } = load('electron/handlers/addComponent.ts');
const { getUuidReplacementPairs } = load('electron/handlers/sceneKit.ts');
const { createSuperTurboFiles } = load('electron/templates/superTurbo.ts');
const bases = { TurboButton: 'f4381fc6-9f24-4ff6-9471-f49a2e39fbf1', TurboButtonSwitcher: '9af5336b-738e-4ca0-b133-7f9bdc063d4e', GameInit: '7a13c83b-5d2e-47a6-8096-ffbaa8d0497a' };

function fixture(shared = false) {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'add-super-turbo-')));
    const scenePath = path.join(root, 'g9876L.scene');
    fs.writeFileSync(scenePath, '[]');
    const refs = {};
    const objects = Object.entries(bases).map(([name, uuid], index) => ({ __type__: getUuidReplacementPairs(uuid, uuid).find(pair => pair.from.length === (index === 0 ? 36 : index === 1 ? 22 : 23)).from, node: { __id__: index }, activeButton: { __id__: 55 }, asset: { __uuid__: uuid } }));
    for (const [index, role] of Object.keys(bases).entries()) {
        refs[role] = shared ? scenePath : path.join(root, `${role}.prefab`);
        if (!shared) fs.writeFileSync(refs[role], JSON.stringify([objects[index]], null, 2));
    }
    if (shared) fs.writeFileSync(scenePath, JSON.stringify(objects, null, 2));
    const originals = new Map([...new Set(Object.values(refs))].map(file => [file, fs.readFileSync(file, 'utf8')]));
    return { root, refs, request: { feature: 'super-turbo', scenePath, uuids: { ...bases } }, originals, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test('creates four scripts/meta files, replaces all UUID formats and preserves property refs', () => {
    const f = fixture();
    try {
        const result = addSuperTurbo(f.request);
        assert.equal(result.gameId, '9876'); assert.equal(result.files.length, 8);
        assert.equal(result.files.filter(file => file.filePath.endsWith('.ts')).length, 4);
        for (const ref of result.refs) {
            assert.equal(ref.replacements, 1);
            const before = JSON.parse(f.originals.get(ref.filePath))[0];
            const after = JSON.parse(fs.readFileSync(ref.filePath, 'utf8'))[0];
            assert.notEqual(after.__type__, before.__type__);
            assert.deepEqual({ ...after, __type__: before.__type__ }, before);
            const script = result.files.find(file => file.filePath.endsWith(`/${ref.component}9876.ts`));
            const uuid = JSON.parse(fs.readFileSync(`${script.filePath}.meta`, 'utf8')).uuid;
            assert.ok(getUuidReplacementPairs(bases[ref.component], uuid).some(pair => pair.to === after.__type__));
        }
        for (const file of result.files.filter(file => file.filePath.endsWith('.ts'))) {
            const content = fs.readFileSync(file.filePath, 'utf8');
            assert.ok(!content.includes('9670')); assert.equal(ts.createSourceFile(file.filePath, content, ts.ScriptTarget.Latest).parseDiagnostics.length, 0);
        }
        const turbo = fs.readFileSync(path.join(f.root, 'scripts', 'Gui', 'TurboButton9876.ts'), 'utf8');
        assert.ok(turbo.includes("// import { SOUND_CONFIG } from '../DataConfig/SoundConfig9876';"));
        assert.ok(turbo.includes('// this.soundPlayer?.playSfx(SOUND_CONFIG.BTN_SUPERTURBO_ON);'));
        assert.ok(!result.warnings.some(warning => warning.includes('BTN_SUPERTURBO_ON')));
    } finally { f.cleanup(); }
});

test('supports three refs in the same scene and is idempotent', () => {
    const f = fixture(true);
    try {
        const first = addSuperTurbo(f.request);
        const snapshots = new Map([...first.files.map(file => file.filePath), f.request.scenePath].map(file => [file, fs.readFileSync(file, 'utf8')]));
        assert.equal(first.refs.reduce((sum, ref) => sum + ref.replacements, 0), 3);
        const second = addSuperTurbo(f.request);
        assert.ok(second.refs.every(ref => ref.replacements === 0)); assert.ok(second.files.every(file => file.status === 'exists'));
        for (const [file, content] of snapshots) assert.equal(fs.readFileSync(file, 'utf8'), content);
    } finally { f.cleanup(); }
});

test('wrong final ref aborts before any scripts, metas or target writes', () => {
    const f = fixture();
    try {
        fs.writeFileSync(f.refs.GameInit, '[]');
        assert.throws(() => addSuperTurbo(f.request), /no matching script component/);
        assert.ok(!fs.existsSync(path.join(f.root, 'scripts')));
        assert.equal(fs.readFileSync(f.refs.TurboButton, 'utf8'), f.originals.get(f.refs.TurboButton));
    } finally { f.cleanup(); }
});

test('overwrites customized script content, preserves existing meta UUIDs and rejects invalid UUID inputs', () => {
    const f = fixture();
    try {
        const custom = path.join(f.root, 'scripts/Gui/TurboButton9876.ts');
        fs.mkdirSync(path.dirname(custom), { recursive: true }); fs.writeFileSync(custom, '// Custom source');
        const uuid = '11111111-2222-4333-8444-555555555555';
        const meta = JSON.stringify({ uuid, importer: 'typescript', custom: true });
        fs.writeFileSync(`${custom}.meta`, meta);
        const result = addSuperTurbo(f.request);
        assert.equal(fs.readFileSync(custom, 'utf8'), createSuperTurboFiles('9876').find(file => file.name === 'TurboButton9876').content);
        assert.equal(fs.readFileSync(`${custom}.meta`, 'utf8'), meta);
        assert.equal(result.files.find(file => file.filePath === custom).status, 'updated');
        const linked = JSON.parse(fs.readFileSync(f.refs.TurboButton, 'utf8'))[0].__type__;
        assert.ok(getUuidReplacementPairs(bases.TurboButton, uuid).some(pair => pair.to === linked));
        f.request.uuids.GameInit = path.resolve('package.json');
        assert.throws(() => addSuperTurbo(f.request), /must be a full UUID/);
        f.request.uuids.GameInit = f.request.uuids.TurboButton;
        assert.throws(() => addSuperTurbo(f.request), /different UUID/);
    } finally { f.cleanup(); }
});

test('write failure rolls back all changed refs and new files', () => {
    const f = fixture();
    const write = fs.writeFileSync;
    let failOnce = true;
    try {
        fs.writeFileSync = (file, ...args) => {
            if (file === f.refs.GameInit && failOnce) { failOnce = false; throw new Error('Simulated write failure'); }
            return write(file, ...args);
        };
        assert.throws(() => addSuperTurbo(f.request), /rolled back/);
        fs.writeFileSync = write;
        for (const [file, content] of f.originals) assert.equal(fs.readFileSync(file, 'utf8'), content);
        assert.ok(!fs.existsSync(path.join(f.root, 'scripts/Core/GameInit9876.ts')));
        assert.ok(!fs.existsSync(path.join(f.root, 'scripts/Gui/TurboButton9876.ts.meta')));
    } finally { fs.writeFileSync = write; f.cleanup(); }
});

test('re-running replaces all four existing scripts and restores customized contents if a write fails', () => {
    const f = fixture();
    const write = fs.writeFileSync;
    try {
        const first = addSuperTurbo(f.request);
        const scripts = first.files.filter(file => file.filePath.endsWith('.ts'));
        const metas = new Map(first.files.filter(file => file.filePath.endsWith('.meta')).map(file => [file.filePath, fs.readFileSync(file.filePath, 'utf8')]));
        const originals = new Map(scripts.map(file => [file.filePath, '// customized existing content that must be completely replaced\n'.repeat(10)]));
        for (const [file, content] of originals) write(file, content);
        let failOnce = true;
        fs.writeFileSync = (file, ...args) => {
            if (file === scripts[2].filePath && failOnce) { failOnce = false; throw new Error('Existing script write failure'); }
            return write(file, ...args);
        };
        assert.throws(() => addSuperTurbo(f.request), /rolled back/);
        fs.writeFileSync = write;
        for (const [file, content] of originals) assert.equal(fs.readFileSync(file, 'utf8'), content);
        const second = addSuperTurbo(f.request);
        assert.equal(second.files.filter(file => file.status === 'updated').length, 4);
        assert.ok(second.refs.every(ref => ref.replacements === 0));
        for (const template of createSuperTurboFiles('9876')) {
            const file = path.join(f.root, 'scripts', template.folder, `${template.name}.ts`);
            assert.equal(fs.readFileSync(file, 'utf8'), template.content);
        }
        for (const [file, content] of metas) assert.equal(fs.readFileSync(file, 'utf8'), content);
    } finally { fs.writeFileSync = write; f.cleanup(); }
});

test('editable UUIDs find nested game prefabs without changing another scene', () => {
    const f = fixture();
    try {
        const custom = '11111111-2222-4333-8444-555555555555';
        f.request.uuids.TurboButton = custom;
        const nested = path.join(f.root, 'data/prefabs/UI/Turbo.prefab');
        fs.mkdirSync(path.dirname(nested), { recursive: true });
        const content = JSON.stringify([{ __type__: custom, preserved: { __id__: 9 } }]);
        fs.writeFileSync(nested, content);
        fs.rmSync(f.refs.TurboButton);
        const otherScene = path.join(f.root, 'g9999L.scene');
        fs.writeFileSync(otherScene, content);
        const result = addSuperTurbo(f.request);
        assert.ok(result.refs.some(ref => ref.filePath === nested && ref.component === 'TurboButton'));
        assert.equal(fs.readFileSync(otherScene, 'utf8'), content);
        const updated = JSON.parse(fs.readFileSync(nested, 'utf8'))[0];
        assert.notEqual(updated.__type__, custom);
        assert.deepEqual(updated.preserved, { __id__: 9 });
    } finally { f.cleanup(); }
});
