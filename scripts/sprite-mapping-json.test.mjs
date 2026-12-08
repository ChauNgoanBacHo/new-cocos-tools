import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const code = ts.transpileModule(fs.readFileSync('src/features/game-layer/sprite-mapping-json.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { parseSpriteMappingJson: parse, exportSpriteMappingJson: serialize } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const treeCode = ts.transpileModule(fs.readFileSync('src/features/game-layer/sprite-mapping-tree.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { buildSpriteMappingTree: tree } = await import(`data:text/javascript;base64,${Buffer.from(treeCode).toString('base64')}`);

test('node tree follows scene paths, not imported asset folder groups', () => {
    const rows = parse(fs.readFileSync('replace-sprite-9686.json', 'utf8'));
    const root = tree(rows);
    assert.deepEqual(root.children.map(child => child.name), ['GameMode', 'UIManager', 'PopupControl']);
    assert.equal(root.count, 24);
    assert.deepEqual(root.children[0].rows.map(row => row.path), ['GameMode/BG_MainG', 'GameMode/BoardG']);
    const ui = root.children.find(child => child.name === 'UIManager');
    assert.ok(ui.children.some(child => child.name === 'PortraitBet'));
    assert.ok(ui.rows.some(row => row.path === 'UIManager/IconPromotion'));
    assert.ok(!root.children.some(child => child.name === 'Ungrouped' || child.name === 'BigSprite'));
    const nested = tree([{ path: 'Canvas/Director/UIManager/Bet/Up', value: 'Plus' }, { path: 'GameMode/Bet/Up', value: 'Other' }, { path: '', value: '' }]);
    assert.equal(nested.children[0].path, 'UIManager');
    assert.equal(nested.children[0].children[0].path, 'UIManager/Bet');
    assert.equal(nested.children[1].children[0].path, 'GameMode/Bet');
    assert.equal(nested.rows.length, 1);
});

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

test('grouped 9686 mappings roundtrip with folder names and four ordered button states', () => {
    const document = JSON.parse(fs.readFileSync('replace-sprite-9686.json', 'utf8'));
    assert.equal(document.version, 2);
    const rows = parse(JSON.stringify(document));
    assert.equal(rows.length, 24);
    assert.equal(rows[0].group, 'BigSprite');
    assert.equal(rows.find(row => row.path.endsWith('MenuButton')).group, 'MainUI');
    assert.deepEqual(parse(serialize(rows)), rows);
    assert.deepEqual(rows.find(row => row.path.endsWith('MenuButton')).value.split(','), ['Btn_Menu_Normal', 'Btn_Menu_Pressed', 'Btn_Menu_Hover', 'Btn_Menu_Disable']);
});

test('legacy mappings export into Ungrouped without guessing folder from paths', () => {
    const rows = [{ path: 'UIManager/Foo', value: 'Foo' }];
    const document = JSON.parse(serialize(rows));
    assert.equal(document.groups[0].name, 'Ungrouped');
    assert.deepEqual(parse(JSON.stringify(document)), rows);
});

test('version 2 preserves ordered fallback cases for the same node', () => {
    const rows = [{ path: 'GameMode/BG_MainG', value: 'BG_Top_MainG' }, { path: 'GameMode/BG_MainG', value: 'BG_MainG' }];
    assert.deepEqual(parse(serialize(rows)), rows);
    const grouped = [{ path: 'Other', value: 'Other', group: 'A' }, { path: 'Target', value: 'Preferred', group: 'B' }, { path: 'Target', value: 'Fallback', group: 'A' }];
    assert.deepEqual(parse(serialize(grouped)).filter(row => row.path === 'Target').map(row => row.value), ['Preferred', 'Fallback']);
});

test('defaults prioritize 9691 landscape, retain all older cases and migrate only untouched presets', () => {
    const source = fs.readFileSync('src/components/ReplaceSprite.tsx', 'utf8');
    const parsed = ts.createSourceFile('ReplaceSprite.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const names = new Set(['createDefaultMappingRows', 'mergeDefaultMappingRows', 'isLegacyDefault', 'normalizeMappingRowValue', 'stripDefaultNodeRoot', 'stripGameIdPrefix']);
    const selected = parsed.statements.filter(statement =>
        (ts.isFunctionDeclaration(statement) && names.has(statement.name?.text)) ||
        (ts.isVariableStatement(statement) && statement.declarationList.declarations.some(declaration => declaration.name.getText(parsed) === 'LEGACY_MAPPING_ROWS'))
    ).map(statement => statement.getText(parsed)).join('\n');
    const code = ts.transpileModule(selected, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const { defaults, legacy, previous, isLegacyDefault } = new Function('parseSpriteMappingJson', 'default9686Json', 'default9691Json', code + '\nreturn { defaults: createDefaultMappingRows(), legacy: LEGACY_MAPPING_ROWS, previous: mergeDefaultMappingRows([...parseSpriteMappingJson(default9686Json), ...LEGACY_MAPPING_ROWS]), isLegacyDefault };')(parse, fs.readFileSync('replace-sprite-9686.json', 'utf8'), fs.readFileSync('replace-sprite-9691.json', 'utf8'));
    assert.ok(defaults.length > legacy.length);
    assert.equal(new Set(defaults.map(row => row.id)).size, defaults.length);
    assert.equal(new Set(defaults.map(row => JSON.stringify([row.path, row.value]))).size, defaults.length);
    for (const row of [...legacy, ...parse(fs.readFileSync('replace-sprite-9686.json', 'utf8')), ...parse(fs.readFileSync('replace-sprite-9691.json', 'utf8'))]) {
        const normalized = parse(JSON.stringify({ version: 1, mappings: [{ path: row.path, value: row.value }] }))[0];
        assert.ok(defaults.some(item => item.path === normalized.path && item.value === normalized.value));
    }
    assert.deepEqual(parse(serialize(defaults)).map(({path,value})=>({path,value})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))), defaults.map(({path,value})=>({path,value})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
    assert.equal(isLegacyDefault(legacy), true);
    assert.equal(isLegacyDefault(previous), true);
    assert.equal(isLegacyDefault(previous.map((row, index) => index === 0 ? { ...row, value: 'Customized' } : row)), false);
    assert.equal(defaults.find(row => row.path === 'GameMode/BG_MainG').value, 'BG_MainG');
    assert.equal(defaults.find(row => row.path === 'GameMode/BoardG').value, 'BoardG');
    const landscape = defaults.filter(row => !row.portrait);
    assert.ok(defaults.some(row => row.portrait));
    assert.ok(!landscape.some(row => row.path.includes('PortraitBet') || row.path.includes('BetHistoryPortrait')));
    assert.ok(!landscape.some(row => row.value === 'BG_Top_MainG' || row.value === 'BoardG_Full'));
    assert.ok(landscape.some(row => row.path === 'UIManager/Bet/BetIncrease'));
    assert.ok(defaults.some(row => row.path === 'UIManager/PortraitBet/BetIncrease' && row.portrait));
    assert.equal(defaults.find(row => row.path === 'PopupControl/SettingPanel/Title_Setting').value, 'Title_Settings');
    for (const panel of ['SettingPanel', 'TutorialPopup']) {
        assert.equal(defaults.find(row => row.path === `PopupControl/${panel}/PanelS_Half_R`).value, 'Panel_S');
    }
    assert.equal(parse(fs.readFileSync('replace-sprite-9691.json', 'utf8')).length, 61);
    assert.equal(isLegacyDefault(legacy.map((row, index) => index === 0 ? { ...row, value: 'Custom' } : row)), false);
    assert.equal(isLegacyDefault(legacy.slice(1)), false);
});

test('portrait scope survives JSON roundtrip and rejects non-boolean flags', () => {
    const rows = [{ path: 'UIManager/PortraitBet/BetIncrease', value: 'Normal,Pressed,Hover,Disable', portrait: true }];
    assert.deepEqual(parse(serialize(rows)), rows);
    assert.throws(() => parse(JSON.stringify({ version: 2, groups: [{ name: 'MainUI', mappings: [{ ...rows[0], portrait: 'true' }] }] })));
});

test('rejects duplicate groups, cross-group node duplicates, partial button states and empty groups', () => {
    const group = (name, path = 'Node', value = 'Asset') => ({ name, mappings: [{ path, value }] });
    for (const groups of [
        [group('MainUI'), group(' MainUI ', 'Other')],
        [group('MainUI'), group('Other', 'Canvas/Director/Node')],
        [group('')], [group('Bad\nName')],
        [{ name: 'MainUI', mappings: [] }],
        [group('MainUI', 'Node', 'Normal,Pressed')],
        [group('MainUI', 'Node', 'Normal,,Hover,Disable')],
    ]) assert.throws(() => parse(JSON.stringify({ version: 2, groups })));
    assert.throws(() => serialize([{ path: 'Node', value: 'Normal,,Hover,Disable', group: 'MainUI' }]));
});
