import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const code = ts.transpileModule(fs.readFileSync('src/features/game-layer/sprite-mapping-json.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { parseSpriteMappingJson: parse, exportSpriteMappingJson: serialize } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('sample roundtrips without game-specific IDs or spaces after commas', () => {
    const rows = parse(fs.readFileSync('replace-sprite-mappings.example.json', 'utf8'));
    assert.deepEqual(parse(serialize(rows)), rows);
    assert.ok(!rows[1].value.includes(', '));
});

test('normalizes BOM, absolute root, game prefix and comma whitespace', () => {
    assert.deepEqual(parse('\uFEFF' + JSON.stringify({ version: 1, mappings: [{ path: ' Canvas/Director/UI/Button ', value: '9728_Normal, 9728_Pressed' }] })), [{ path: 'UI/Button', value: 'Normal,Pressed' }]);
});

test('rejects invalid documents and duplicate or incomplete rows', () => {
    for (const document of [null, [], {}, { version: 2, mappings: [] }, { version: 1, mappings: [] },
        { version: 1, mappings: [{ path: 'X', value: ['A'] }] },
        { version: 1, mappings: [{ path: 'X', value: '' }] },
        { version: 1, mappings: [{ path: 'X', value: 'A,' }] },
        { version: 1, mappings: [{ path: 'X', value: 'A\nB' }] },
        { version: 1, mappings: [{ path: 'X', value: 'A' }, { path: 'Canvas/Director/X', value: 'B' }] }]) {
        assert.throws(() => parse(JSON.stringify(document)));
    }
    assert.throws(() => parse('{broken'));
    assert.throws(() => serialize([{ path: '', value: 'A' }]));
});
