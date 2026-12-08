import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = fs.readFileSync('electron/handlers/replaceSprite.ts', 'utf8') + '\nexport { replaceSprites };';
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)(name => name === 'electron' ? { ipcMain: {}, dialog: {} } : require(name), module, module.exports);

test('missing nodes/assets continue; first successful case wins without matching wrong parent path', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sprite-fallback-'));
    try {
        const scene = path.join(root, 'g9686.scene');
        const objects = [
            { __type__: 'cc.Node', _name: 'Canvas', _parent: null },
            { __type__: 'cc.Node', _name: 'Director', _parent: { __id__: 0 } },
            { __type__: 'cc.Node', _name: 'GameMode', _parent: { __id__: 1 } },
            { __type__: 'cc.Node', _name: 'BG_MainG', _parent: { __id__: 2 }, _components: [{ __id__: 4 }] },
            { __type__: 'cc.Sprite', _spriteFrame: { __uuid__: 'original' } },
            { __type__: 'cc.Node', _name: 'BoardG', _parent: { __id__: 2 }, _components: [{ __id__: 6 }] },
            { __type__: 'cc.Sprite', _spriteFrame: { __uuid__: 'original-board' } },
        ];
        const image = (name, uuid) => fs.writeFileSync(path.join(root, `9686_${name}.png.meta`), JSON.stringify({ importer: 'image', subMetas: { frame: { importer: 'sprite-frame', uuid } } }));
        image('Preferred', 'preferred'); image('Fallback', 'fallback'); image('Board', 'board');
        fs.writeFileSync(scene, JSON.stringify(objects));
        const result = module.exports.replaceSprites(scene, '9686', [
            'GameMode/Absent = Preferred',
            'WrongParent/BG_MainG = Fallback',
            'GameMode/BG_MainG = MissingAsset',
            'GameMode/BG_MainG = Preferred',
            'GameMode/BG_MainG = Fallback',
            'GameMode/BoardG = MissingBoard',
            'GameMode/BoardG = Board',
        ].join('\n'));
        assert.equal(result.replacedCount, 2);
        assert.equal(result.details.filter(detail => detail.status === 'missing-node').length, 2);
        assert.equal(result.details.filter(detail => detail.status === 'missing-asset').length, 2);
        const saved = JSON.parse(fs.readFileSync(scene, 'utf8'));
        assert.equal(saved[4]._spriteFrame.__uuid__, 'preferred');
        assert.equal(saved[6]._spriteFrame.__uuid__, 'board');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
