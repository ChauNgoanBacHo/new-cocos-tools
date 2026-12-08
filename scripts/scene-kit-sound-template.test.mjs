import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = fs.readFileSync('electron/handlers/sceneKit.ts', 'utf8') + '\nexport { createSlotSoundPlayerModuleTemplate, createSlotButtonNormalTemplate, createJackpotWinModuleTemplate, createTotalWinModuleTemplate, createWinEffectModuleTemplate, createWinAmountModuleTemplate, createPaylineSymbolModuleTemplate, getBoilerplateFiles };';
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)(name => name === 'electron' ? { dialog: {}, ipcMain: { handle() {} } } : require(name), module, module.exports);
const generate = module.exports.createSlotSoundPlayerModuleTemplate;

test('Starter Kit generates shared director mixin, writer and both directors for each Cocos version', () => {
    for (const sourceType of ['scene', 'fire']) {
        for (const gameId of ['9728', '9678']) {
            const files = module.exports.getBoilerplateFiles(`/game/g${gameId}L.${sourceType}`, gameId, [3, 3, 3, 3, 3], sourceType);
            const get = name => {
                const matches = files.filter(file => file.filePath === `/game/scripts/GameMode/${name}${gameId}.ts`);
                assert.equal(matches.length, 1);
                assert.equal(matches[0].mode, 'overwrite');
                const parsed = ts.createSourceFile(`${name}.ts`, matches[0].content, ts.ScriptTarget.Latest);
                assert.equal(parsed.parseDiagnostics.length, 0);
                return matches[0].content;
            };
            const common = get('CommonGameDirectorModule');
            assert.ok(common.includes(`export function CommonGameDirectorModule${gameId}<T extends new (...args: any[]) => GameModeDirectorModule>(Base: T)`));
            assert.ok(common.includes(`cc-common/${sourceType === 'fire' ? 'cc-slot-module' : 'cc30-slot-module'}/GameMode/GameModeDirectorModule`));
            const normal = get('NormalGameDirectorModule');
            const free = get('FreeGameDirectorModule');
            for (const [content, base] of [[normal, 'NormalGameDirectorModule'], [free, 'FreeGameDirectorModule']]) {
                assert.ok(content.includes(`extends CommonGameDirectorModule${gameId}(${base})`));
                assert.ok(content.includes(`from './CommonGameDirectorModule${gameId}'`));
                assert.ok(content.includes(sourceType === 'fire' ? '@ccclass\n' : `@ccclass('${base}${gameId}')`));
            }
            assert.ok(normal.includes(`GAME_EVENT_${gameId}.PRE_RESUME_FREE_GAME_MATRIX`));
            assert.ok(normal.includes('if (this.gameSettings.isAutoSpin)'));
            assert.ok(normal.includes('return this.delayAction(0.5);'));
            assert.ok(normal.includes('delayAutoSpin(): Promise<void>'));
            assert.ok(free.includes("this.moduleEvent.emit('SYNC_TABLE', data, GAME_MODE_ENUM.FREE_GAME);"));
            const writer = get('NormalGameWriterModule');
            assert.ok(writer.includes('const listScript = super.makeScriptResumeNormalGame();'));
            assert.ok(writer.includes('listScript.unshift({'));
            assert.ok(writer.includes('command: "_resumeWallet"'));
            assert.ok(writer.includes('const listAction = super.makeScriptShowResultFinal();'));
            assert.ok(writer.includes('listAction.push({'));
            assert.ok(writer.includes('command: "_checkDelayAutoSpin"'));
            assert.ok(!writer.includes('eno.generateScriptAction'));
            assert.ok(normal.includes('GAME_MODE_ENUM, GameUIEvents, NormalGameDirectorModule'));
            assert.ok(normal.includes('const resumeWinAmount = winAmount || this.dataStore.getResumeWinAmount();'));
            assert.ok(normal.includes('return this.eventManager.emit(GameUIEvents.WIN_AMOUNT.SYNC_WIN_AMOUNT, resumeWinAmount);'));
        }
    }
});

test('PaylineSymbolModule keeps superclass calls and music stops without optional SFX', () => {
    for (const sourceType of ['scene', 'fire']) {
        const content = module.exports.createPaylineSymbolModuleTemplate('9678', sourceType);
        const parsed = ts.createSourceFile('PaylineSymbol.ts', content, ts.ScriptTarget.Latest);
        assert.equal(parsed.parseDiagnostics.length, 0);
        const declaration = parsed.statements.find(ts.isClassDeclaration);
        assert.equal(declaration.name.text, 'PaylineSymbolModule9678');
        const special = declaration.members.find(member => member.name?.getText(parsed) === 'showSpecialSymbolById');
        const jackpot = declaration.members.find(member => member.name?.getText(parsed) === 'showJackpotLine');
        assert.equal(special.body.statements[0].getText(parsed), 'super.showSpecialSymbolById(symbolId, duration);');
        const condition = special.body.statements[1];
        assert.equal(condition.expression.getText(parsed), 'symbolId === GameConstant9678.SCATTER_SYMBOL');
        assert.equal(condition.thenStatement.statements.length, 1);
        assert.equal(condition.thenStatement.statements[0].getText(parsed), 'this.soundPlayer.stopMusic();');
        assert.equal(jackpot.body.statements.length, 2);
        assert.equal(jackpot.body.statements[0].getText(parsed), 'super.showJackpotLine(payLine, duration);');
        assert.equal(jackpot.body.statements[1].getText(parsed), 'this.soundPlayer.stopMusic();');
        assert.ok(!parsed.statements.some(statement => ts.isImportDeclaration(statement) && statement.getText(parsed).includes('SOUND_CONFIG')));
        assert.ok(content.includes("// import { SOUND_CONFIG } from '../DataConfig/SoundConfig9678';"));
    }
});

test('WinAmountModule keeps appear sound and instant-speed guard with optional config sound commented', () => {
    for (const sourceType of ['scene', 'fire']) {
        const content = module.exports.createWinAmountModuleTemplate('9678', sourceType);
        const parsed = ts.createSourceFile('WinAmount.ts', content, ts.ScriptTarget.Latest);
        assert.equal(parsed.parseDiagnostics.length, 0);
        const declaration = parsed.statements.find(ts.isClassDeclaration);
        assert.equal(declaration.name.text, 'WinAmountModule9678');
        const method = name => declaration.members.find(member => member.name?.getText(parsed) === name);
        assert.equal(method('playDisappearSound').body.statements.length, 0);
        assert.ok(method('playSubWinAppear').getText(parsed).includes('this.soundPlayer.playSfx(`SFX_WIN_${winLevel}`, false, 0.7);'));
        assert.ok(method('fadeOutNumber').getText(parsed).includes('this.subWinFrameEffect.node.active && this.gameSettings.gameSpeed !== GAME_SPEED_ENUM.INSTANTLY'));
        assert.ok(method('stopWinEffect').getText(parsed).includes('this.hideSubWinEffect();'));
        assert.ok(method('stopWinEffect').getText(parsed).includes('this.clearLabel();'));
        const identifiers = [];
        function visit(node) { if (ts.isIdentifier(node)) identifiers.push(node.text); ts.forEachChild(node, visit); }
        visit(parsed);
        assert.ok(!identifiers.includes('SOUND_CONFIG'));
        assert.ok(content.includes("// import { SOUND_CONFIG } from '../DataConfig/SoundConfig9678';"));
    }
});

test('WinEffectModule disables optional SFX while preserving timing and Cocos conventions', () => {
    for (const sourceType of ['scene', 'fire']) {
        const content = module.exports.createWinEffectModuleTemplate('9678', sourceType);
        const parsed = ts.createSourceFile('WinEffect.ts', content, ts.ScriptTarget.Latest);
        assert.equal(parsed.parseDiagnostics.length, 0);
        const declaration = parsed.statements.find(ts.isClassDeclaration);
        assert.equal(declaration.name.text, 'WinEffectModule9678');
        const method = name => declaration.members.find(member => member.name?.getText(parsed) === name);
        for (const name of ['playSfxFastBigWin', 'playSoundCounting', 'playSoundCountingEnd']) {
            assert.equal(method(name).body.statements.length, 0);
        }
        assert.equal(method('geHitSfx').body.statements[0].getText(parsed), "return '';" );
        const identifiers = [];
        function visit(node) { if (ts.isIdentifier(node)) identifiers.push(node.text); ts.forEachChild(node, visit); }
        visit(parsed);
        assert.ok(!identifiers.includes('SOUND_CONFIG'));
        assert.ok(content.includes('// import { SOUND_CONFIG } from \'../DataConfig/SoundConfig9678\';'));
        assert.ok(method('playSoundStart').getText(parsed).includes('this.fadeOutMusic(0.5);'));
        assert.ok(method('playSoundStart').getText(parsed).includes('this.bigWinSoundTime = timer.elapsed;'));
        assert.ok(method('finish').getText(parsed).includes('this.fadeInMusic(0.5);'));
        assert.ok(method('finish').getText(parsed).includes('eno.fadeOut(this.winAmount, 0.2)'));
        if (sourceType === 'fire') {
            assert.ok(content.includes('private _tweenSound: cc.Tween = null!;'));
            assert.ok(content.includes("private playingLevelSfx: string = '';"));
            assert.ok(content.includes('cc-slot-module/SlotModuleExport'));
        } else {
            assert.ok(content.includes("@ccclass('WinEffectModule9678')"));
        }
    }
});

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

test('SlotButtonNormal resets hold on touch start only and leaves optional sound commented', () => {
    for (const sourceType of ['scene', 'fire']) {
        const content = module.exports.createSlotButtonNormalTemplate('9728', sourceType);
        const parsed = ts.createSourceFile('Button.ts', content, ts.ScriptTarget.Latest);
        assert.equal(parsed.parseDiagnostics.length, 0);
        const declaration = parsed.statements.find(ts.isClassDeclaration);
        const start = declaration.members.find(member => member.name?.getText(parsed) === 'onTouchStart');
        const cancel = declaration.members.find(member => member.name?.getText(parsed) === 'onTouchCancel');
        assert.equal(start.body.statements[0].getText(parsed), 'this.isHold = false;');
        assert.ok(!cancel.getText(parsed).includes('this.isHold = false;'));
        assert.ok(content.includes('// import { SOUND_CONFIG } from "../DataConfig/SoundConfig9728";'));
        assert.ok(content.includes('// this.soundPlayer.playSfx(SOUND_CONFIG.BTN_AUTO);'));
        assert.ok(content.includes('BUTTON_EVENT_9728.CANCEL_HOLD_ANIM'));
    }
});

test('JackpotWinModule keeps optional sound disabled and preserves finish effects', () => {
    for (const sourceType of ['scene', 'fire']) {
        const content = module.exports.createJackpotWinModuleTemplate('9728', sourceType);
        const parsed = ts.createSourceFile('Jackpot.ts', content, ts.ScriptTarget.Latest);
        assert.equal(parsed.parseDiagnostics.length, 0);
        const declaration = parsed.statements.find(ts.isClassDeclaration);
        for (const name of ['playSoundStart', 'playSoundCountingEnd', 'playSoundSkip']) {
            const method = declaration.members.find(member => member.name?.getText(parsed) === name);
            assert.equal(method.body.statements.length, 0);
        }
        assert.ok(content.includes("// import { SOUND_CONFIG } from '../DataConfig/SoundConfig9728';"));
        assert.ok(content.includes('// this.fadeOutMusic(0.5);'));
        assert.ok(content.includes('this.fadeInMusic(0.5);'));
        assert.ok(content.includes('eno.fadeOut(this.winAmount, 0.3);'));
        assert.ok(content.includes('eno.setOpacity(this.winAmount, 255);'));
        assert.ok(content.includes('this.playSoundEnd();'));
    }
});

test('TotalWinModule comments SFX while retaining music fades, counting and exit', () => {
    for (const sourceType of ['scene', 'fire']) {
        const content = module.exports.createTotalWinModuleTemplate('9728', sourceType);
        const parsed = ts.createSourceFile('TotalWin.ts', content, ts.ScriptTarget.Latest);
        assert.equal(parsed.parseDiagnostics.length, 0);
        const declaration = parsed.statements.find(ts.isClassDeclaration);
        for (const name of ['playSoundEnd', 'playSoundCountingEnd']) {
            assert.equal(declaration.members.find(member => member.name?.getText(parsed) === name).body.statements.length, 0);
        }
        const start = declaration.members.find(member => member.name?.getText(parsed) === 'playSoundStart');
        assert.equal(start.body.statements.length, 1);
        assert.equal(start.body.statements[0].getText(parsed), 'this.fadeOutMusic(0.5);');
        const exit = declaration.members.find(member => member.name?.getText(parsed) === 'exit');
        assert.equal(exit.body.statements.length, 1);
        assert.equal(exit.body.statements[0].getText(parsed), 'super.exit(_data, _callback);');
        const identifiers = [];
        function visit(node) { if (ts.isIdentifier(node)) identifiers.push(node.text); ts.forEachChild(node, visit); }
        visit(parsed);
        assert.ok(!identifiers.includes('SOUND_CONFIG'));
        assert.ok(content.includes("// import { SOUND_CONFIG } from '../DataConfig/SoundConfig9728';"));
        assert.ok(content.includes('this.fadeInMusic(0.5);'));
        assert.ok(content.includes('super.startUpdateWinAmount();'));
        assert.ok(content.includes('eno.setOpacity(this.winAmount, 255)'));
    }
});
