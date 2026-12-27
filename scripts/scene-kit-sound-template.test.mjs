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

test('new Big Win is default, advances one level per click and retains legacy as an explicit option', () => {
    for (const sourceType of ['scene', 'fire']) {
        const files = module.exports.getBoilerplateFiles(`/game/g9691L.${sourceType}`, '9691', [3, 3, 3, 3, 3], sourceType);
        const content = files.find(file => file.filePath.endsWith('/WinEffectModule9691.ts')).content;
        const parsed = ts.createSourceFile('WinEffect.ts', content, ts.ScriptTarget.Latest, true);
        assert.equal(parsed.parseDiagnostics.length, 0);
        assert.ok(content.includes('const SKIP_CONFIG ='));
        assert.ok(content.includes('class WinEffectModule9691'));
        assert.ok(content.includes('CLICK_DELAY: 0.5'));
        assert.ok(!content.includes('9728'));
        const declaration = parsed.statements.find(ts.isClassDeclaration);
        const method = declaration.members.find(member => member.name?.getText(parsed) === 'onClick');
        const callbacks = [];
        const chain = { delay() { return this; }, call(callback) { callbacks.push(callback); return this; }, start() { return { stop() {} }; } };
        const methodCode = ts.transpileModule(`class Probe { ${method.getText(parsed)} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
        const Probe = new Function('tween', 'cc', 'WinEffectLevelEnum', 'SOUND_DURATION', 'SKIP_CONFIG', methodCode + '\nreturn Probe;')(() => chain, { tween: () => chain }, { BIG: 0, MEGA: 1, SUPER: 2 }, { 0: 4.2, 1: 9.8 }, { COUNT_DURATION: 0.3, PULSE_DELAY: 8 / 60, PULSE_HALF_DURATION: 0.12 });
        const instance = new Probe();
        const levels = [], amounts = [];
        Object.assign(instance, { _isUpdating: true, _skippable: true, changingLevel: false, _currentTitle: 0, endWinEffectLevel: 2,
            content: { winAmount: 10000 }, _megaWinAmount: 100, _superWinAmount: 1000,
            playSoundSkip() {}, setWinAmount(value) { amounts.push(value); },
            changeTitle(value) { this._currentTitle = value; levels.push(value); },
            startSoundClock() {}, startUpdateWinAmount() { this._skippable = true; },
            countAmount(...args) { amounts.push(args); } });
        instance.onClick();
        assert.deepEqual(levels, [1]); assert.deepEqual(amounts, [100]);
        instance.onClick(); assert.deepEqual(levels, [1]);
        callbacks.shift()(); instance.onClick();
        assert.deepEqual(levels, [1, 2]); assert.deepEqual(amounts, [100, 1000]);
        callbacks.shift()(); instance.onClick();
        assert.deepEqual(amounts[2], [10000, 0.3, true]);
        const legacy = module.exports.createWinEffectModuleTemplate('9691', sourceType, 'skip-to-final');
        assert.ok(!legacy.includes('SKIP_CONFIG'));
        assert.ok(legacy.includes('super.updateCurrentTitle();'));
        if (sourceType === 'fire') {
            assert.ok(content.includes('cc.Tween = null!;'));
            assert.ok(content.includes('getScale(new cc.Vec3())'));
            assert.ok(content.includes('scaleX: this.amountScale.x * SKIP_CONFIG.PULSE_SCALE'));
            assert.ok(!content.includes('Tween<Node>'));
            assert.ok(!content.includes('node.scale.clone()'));
        } else {
            assert.ok(content.includes('node.scale.clone()'));
        }
    }
});

test('spin templates guard hold state and update arrow state before the base animation', () => {
    for (const sourceType of ['scene', 'fire']) {
        const normal = module.exports.createSlotButtonNormalTemplate('9691', sourceType);
        const parsed = ts.createSourceFile('Button.ts', normal, ts.ScriptTarget.Latest, true);
        const declaration = parsed.statements.find(ts.isClassDeclaration);
        const methods = declaration.members.filter(member => ['onTouchStart', 'playHoldAnim'].includes(member.name?.getText(parsed)));
        const probeCode = ts.transpileModule(`class Probe extends Base { ${methods.map(method => method.getText(parsed)).join('\n')} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
        const states = { NORMAL: 0, HOVER: 1, SPINNING: 2, DISABLED: 3 };
        class Base { onTouchStart() { this.baseCalls++; } }
        const Probe = new Function('Base', 'SPIN_BUTTON_STATE_ENUM', 'BUTTON_EVENT_9691', probeCode + '\nreturn Probe;')(Base, states, { PLAY_HOLD_ANIM: 'hold' });
        for (const state of Object.values(states)) {
            const instance = new Probe();
            Object.assign(instance, { state, holdToAutoSpin: true, hasPromotion: false, baseCalls: 0, scheduled: 0, emitted: 0,
                scheduleOnce() { this.scheduled++; }, display: { emit() { instance.emitted++; } } });
            instance.onTouchStart(); instance.playHoldAnim();
            const expected = state === states.NORMAL || state === states.HOVER ? 1 : 0;
            assert.equal(instance.baseCalls, expected);
            assert.equal(instance.scheduled, expected);
            assert.equal(instance.emitted, expected);
        }
        const files = module.exports.getBoilerplateFiles(`/game/g9691L.${sourceType}`, '9691', [3, 3, 3, 3, 3], sourceType);
        const spine = files.find(file => file.filePath.endsWith('/SlotButtonSpine9691.ts')).content;
        const spineAst = ts.createSourceFile('Spine.ts', spine, ts.ScriptTarget.Latest, true);
        assert.equal(spineAst.parseDiagnostics.length, 0);
        assert.ok(spine.includes('SlotButtonSpine, SPIN_BUTTON_STATE_ENUM'));
        assert.ok(spine.includes(sourceType === 'fire' ? 'private arrowDelay: cc.Tween = null!;' : 'private arrowDelay: Tween<Node> = null;'));
        const spineClass = spineAst.statements.find(ts.isClassDeclaration);
        const change = spineClass.members.find(member => member.name?.getText(spineAst) === 'onStateChange');
        assert.equal(change.body.statements[0].getText(spineAst), 'this.lastState = state;');
        assert.ok(change.body.statements[1].getText(spineAst).includes('this.hideArrow();'));
        assert.equal(change.body.statements[2].getText(spineAst), 'super.onStateChange(state, isAutoSpin);');
        assert.ok(change.getText(spineAst).includes('this.canShowArrow() && !this.arrowDelay'));
    }
});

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
        const content = module.exports.createWinEffectModuleTemplate('9678', sourceType, 'skip-to-final');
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
        assert.ok(content.includes('const DELAY_APPEAR_ANIM = 0.3;'));
        assert.ok(!method('showEffectWin').getText(parsed).includes('super.showEffectWin()'));
        const probeSource = ts.transpileModule(`class Probe { ${method('showEffectWin').getText(parsed)} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
        for (const overlayNode of [null, { active: false }]) {
            const calls = [];
            let delayed;
            const chain = { delay(value) { calls.push(['delay', value]); return this; }, call(callback) { delayed = callback; return this; }, start() { calls.push('start'); return this; } };
            const Probe = new Function('tween', 'WinEffectLevelEnum', 'SOUND_DURATION', 'DELAY_APPEAR_ANIM', probeSource + '\nreturn Probe;')(() => chain, { BIG: 0 }, { 0: 4.2 }, 0.3);
            const instance = new Probe();
            Object.assign(instance, { delayHideTime: 0.5, winInfo: { active: false }, overlayNode,
                getEndWinEffectLevel: () => 0, playBigWinAnimation: () => calls.push('appear'),
                playSoundStart: () => calls.push('sound'), initValue: () => calls.push('init'),
                startParticle: () => calls.push('particle'), startUpdateWinAmount: () => calls.push('count') });
            instance.showEffectWin();
            assert.equal(instance.animDuration, 3.7);
            assert.equal(instance.winInfo.active, true);
            assert.equal(instance._isShowNormalEffect, true);
            if (overlayNode) assert.equal(overlayNode.active, true);
            assert.deepEqual(calls, ['appear', 'sound', 'init', ['delay', 0.3], 'start']);
            delayed();
            assert.deepEqual(calls.slice(-2), ['particle', 'count']);
        }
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
        const parsed = ts.createSourceFile('Sound.ts', content, ts.ScriptTarget.Latest, true);
        const method = parsed.statements.find(ts.isClassDeclaration).members.find(member => member.name?.getText(parsed) === 'fadeMusicTo');
        const code = ts.transpileModule(`class Probe { ${method.getText(parsed)} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
        const Probe = new Function(code + '\nreturn Probe;')();
        for (const isMuteMusic of [false, true]) for (const isEnableBGM of [false, true]) {
            const calls = [];
            const instance = Object.assign(new Probe(), { isMuteMusic, isEnableBGM, _soundPlayer: { fadeMusicTo(...args) { calls.push(args); } } });
            const complete = () => {};
            instance.fadeMusicTo(0.5, 0.25, complete);
            assert.deepEqual(calls, !isMuteMusic && isEnableBGM ? [[0.5, 0.25, complete]] : []);
        }
        assert.equal(ts.createSourceFile('Sound.ts', content, ts.ScriptTarget.Latest).parseDiagnostics.length, 0);
    }
});

test('Cocos 3.x fadeOutSfx respects backend SFX settings and accepts custom fade duration', () => {
    const content = generate('Gss00013', 'scene');
    const parsed = ts.createSourceFile('Sound.ts', content, ts.ScriptTarget.Latest, true);
    const method = parsed.statements.find(ts.isClassDeclaration).members.find(member => member.name?.getText(parsed) === 'fadeOutSfx');
    const code = ts.transpileModule(`class Probe { ${method.getText(parsed)} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    const Probe = new Function(code + '\nreturn Probe;')();
    for (const isMuteEffect of [false, true]) for (const isEnableSFX of [false, true]) {
        const calls = [];
        const instance = Object.assign(new Probe(), { _soundPlayer: { isMuteEffect, isEnableSFX, stopSfx(...args) { calls.push(args); } } });
        instance.fadeOutSfx('SFX_BIGWIN');
        assert.deepEqual(calls, !isMuteEffect && isEnableSFX ? [['SFX_BIGWIN', { fadeOutMs: 500 }]] : []);
        calls.length = 0;
        instance.fadeOutSfx('SFX_BIGWIN', 1200);
        assert.deepEqual(calls, !isMuteEffect && isEnableSFX ? [['SFX_BIGWIN', { fadeOutMs: 1200 }]] : []);
        calls.length = 0;
        instance.fadeOutSfx('SFX_BIGWIN', 0);
        assert.deepEqual(calls, !isMuteEffect && isEnableSFX ? [['SFX_BIGWIN', { fadeOutMs: 0 }]] : []);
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
        assert.ok(content.includes('const DELAY_APPEAR_ANIM = 0.3;'));
        assert.ok(content.includes('.delay(DELAY_APPEAR_ANIM)'));
        assert.ok(!content.includes('FADE_DURATION'));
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
