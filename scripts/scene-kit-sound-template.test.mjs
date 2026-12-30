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

function nearWinFiles(sourceType = 'scene') {
    return module.exports.getBoilerplateFiles(`/game/g9691L.${sourceType}`, '9691', [3, 3, 3, 3, 3], sourceType);
}

function classProbe(content, Base, dependencies = {}) {
    const parsed = ts.createSourceFile('Probe.ts', content, ts.ScriptTarget.Latest, true);
    assert.equal(parsed.parseDiagnostics.length, 0);
    const declaration = parsed.statements.find(ts.isClassDeclaration);
    const members = declaration.members.filter(member => !ts.canHaveDecorators(member) || !ts.getDecorators(member)?.length);
    const code = ts.transpileModule(`class Probe extends Base { ${members.map(member => member.getText(parsed)).join('\n')} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    return new Function('Base', ...Object.keys(dependencies), code + '\nreturn Probe;')(Base, ...Object.values(dependencies));
}

test('near-win templates wire generic effects, tuning and fast stop without 9831-specific dependencies', () => {
    const files = nearWinFiles();
    const get = name => files.find(file => file.filePath.endsWith('/' + name + '9691.ts')).content;
    const nearWin = get('SlotTableNearWinModule');
    for (const content of [nearWin, get('SlotReelModule'), get('SlotTableModule'), get('TableModuleConfig'), get('GameConstant')]) {
        assert.equal(ts.createSourceFile('Generated.ts', content, ts.ScriptTarget.Latest).parseDiagnostics.length, 0);
        assert.ok(!/9831|DIM_BACKGROUND|ScatterSymbolHandler|MonsterSymbolHandler|VFX_NEARWIN_SCATTER_ANIM/.test(content));
    }
    assert.ok(nearWin.includes('previousNearWinEffect: Node = null;'));
    assert.ok(!/\bAnimation\b/.test(nearWin));
    assert.ok(nearWin.includes('this.useSpine = true;'));
    assert.ok(nearWin.includes('entry.trackTime ='));
    assert.ok(get('SlotTableModule').includes('TableSpinState.STOPPING_IMMEDIATELY'));
    assert.ok(get('EventConfig').includes("STOP_NEAR_WIN: 'STOP_NEAR_WIN_9691'"));
    for (const key of ['NEAR_WIN_START_DELAY', 'NEAR_WIN_STEP', 'NEAR_WIN_SPEED_MULTIPLIER', 'NEAR_WIN_HALF_STEP_MULTIPLIER']) {
        assert.ok(get('TableModuleConfig').includes(`GameConstant9691.${key}`));
        assert.ok(get('SlotReelModule').includes(`this.config.${key}`));
    }
    assert.ok(!nearWinFiles('fire').some(file => file.filePath.includes('SlotTableNearWinModule')));
    assert.ok(!nearWinFiles('fire').find(file => file.filePath.endsWith('/SlotReelModule9691.ts')).content.includes('startNearWin'));
});

test('near-win reel delays slowdown, disables blur and cancels pending activation on fast stop', () => {
    const content = nearWinFiles().find(file => file.filePath.endsWith('/SlotReelModule9691.ts')).content;
    class Base {
        scheduleOnce(callback, delay) { this.pending = { callback, delay }; }
        unschedule(callback) { if (this.pending?.callback === callback) this.pending = null; }
        fastStop() { this.fastStops = (this.fastStops ?? 0) + 1; }
        spinAction() { this.baseSpin = true; }
        spawnSymbol(...args) { return args; }
        resetReel() {} runReelSpin() {}
    }
    const actions = [];
    const chain = { by(time, props) { actions.push({ time, props }); return this; }, call() { return this; }, start() { return { stop() {} }; } };
    const Probe = classProbe(content, Base, { ReelSpinState: { STOPPED: 2 }, tween: () => chain, Vec3: class { constructor(x, y) { this.x = x; this.y = y; } } });
    const reel = Object.assign(new Probe(), { config: { NEAR_WIN_START_DELAY: 0.57, NEAR_WIN_STEP: 25, NEAR_WIN_SPEED_MULTIPLIER: 1.05, NEAR_WIN_HALF_STEP_MULTIPLIER: 1.025 }, currentMode: { speed: 0.1 }, reelManager: { speed: 0.1, stop: 0, state: 1 }, SYMBOL_HEIGHT: 128 });
    reel.holdForNearWin(); assert.equal(reel.reelManager.step, Number.MAX_SAFE_INTEGER);
    reel.startNearWin(); assert.equal(reel.pending.delay, 0.57);
    const pending = reel.pending;
    reel.startNearWin(); assert.equal(reel.pending, pending);
    pending.callback.call(reel);
    assert.equal(reel.reelManager.step, 25);
    assert.equal(reel.spawnSymbol('A', {}, true)[2], false);
    reel.spinAction();
    assert.equal(actions.length, 2);
    assert.equal(actions[0].props.position.y, -64);
    assert.equal(reel.reelManager.speed, 0.10500000000000001);
    reel.fastStop(); assert.equal(reel.pending, null); assert.equal(reel.isNearWin, false); assert.equal(reel.reelManager.speed, 0.1);
    assert.equal(reel.spawnSymbol('A', {}, true)[2], true);
    reel.startNearWin(); reel.fastStop(); assert.equal(reel.pending, null); assert.equal(reel.isNearWinPending, false);
});

test('near-win uses the default Spine animation, synchronizes phase and stops both fades on cleanup', () => {
    const content = nearWinFiles().find(file => file.filePath.endsWith('/SlotTableNearWinModule9691.ts')).content;
    for (const useSpine of [false, true]) {
        const entry = { trackTime: 0 };
        const spine = { setAnimation(...args) { this.played = args; return entry; }, clearTracks() { this.cleared = true; } };
        const fades = [];
        const fade = (node, duration, options) => { const action = { node, duration, options, stopped: false, stop() { this.stopped = true; } }; fades.push(action); return action; };
        class Base { animationName = 'animation'; _getAnimNearWin() { this.spineResolved = this.useSpine; } _playNearWinEffect(col) { this.nearWinEffect.worldPosition = col; } _stopNearWinEffect() { this.nearWinEffect.active = false; } _stopSoundNearWin() {} }
        const Probe = classProbe(content, Base, { TABLE_EVENT_9691: { HIGHLIGHT_NEAR_WIN_REEL: 'highlight' }, sp: { Skeleton: {} }, eno: { setOpacity(node, value) { node.opacity = value; }, fadeOut: fade, fadeIn: fade } });
        const previous = { active: false, getComponent: () => spine, setWorldPosition(value) { this.worldPosition = value; } };
        const effect = Object.assign(new Probe(), { node: { emit() {} }, previousNearWinEffect: previous, nearWinEffect: { active: true, worldPosition: 'old' }, effectReelIndex: 1, useSpine, _nearWinAnim: { getCurrent: () => ({ trackTime: 0.75 }) } });
        effect._getAnimNearWin(); assert.ok(effect.spineResolved);
        effect.crossFadeEffect(2);
        assert.equal(previous.worldPosition, 'old'); assert.equal(effect.nearWinEffect.worldPosition, 2);
        assert.equal(entry.trackTime, 0.75);
        assert.deepEqual(spine.played, [0, 'animation', true]);
        assert.deepEqual(fades.map(action => action.duration), [0.2, 0.2]);
        effect._stopNearWinEffect();
        assert.ok(fades.every(action => action.stopped)); assert.equal(previous.active, false); assert.equal(effect.effectReelIndex, -1);
        assert.ok(spine.cleared);
    }
});

test('near-win dims landed symbols once and immediately restores them for fast stop', () => {
    const content = nearWinFiles().find(file => file.filePath.endsWith('/SlotTableNearWinModule9691.ts')).content;
    class Base {
        resetNearWin() { this._nearWinData = []; this._stopNearWinEffect(); }
        _stopNearWinEffect() { this.nearWinEffect.active = false; }
        _stopSoundNearWin() { this.soundStopped = true; }
        _playNearWinEffect() { this._stopNearWinEffect(); }
    }
    const Probe = classProbe(content, Base, { SlotSymbolModule: { getModuleComponent: symbol => symbol.module }, TABLE_EVENT_9691: { STOP_NEAR_WIN: 'stop', HIGHLIGHT_NEAR_WIN_REEL: 'highlight' } });
    const calls = [];
    const symbol = code => ({ isValid: true, module: { symbolCode: code, enableHighlight: d => calls.push([code, 'enable', d]), disableHighlight: d => calls.push([code, 'disable', d]) } });
    const reel = { getRealSymbols: () => [scatter, normal], startNearWin() { this.started = true; }, stopNearWin() { this.stopped = true; } };
    const scatter = symbol('A'), normal = symbol('C');
    const events = [];
    const effect = Object.assign(new Probe(), { node: { emit(...args) { events.push(args); } }, config: { SCATTER_SYMBOL: 'A' }, nearWinEffect: { active: true }, effectReelIndex: 1, _nearWinData: [{}, { isNearWin: true }], reels: [reel, reel] });
    effect._playNearWinEffect(1); effect._playNearWinEffect(1);
    assert.equal(calls.filter(call => call[1] === 'disable').length, 1);
    assert.ok(reel.started);
    assert.deepEqual(events.at(-1), ['highlight', 1]);
    effect.stopForFastStop();
    assert.deepEqual(calls.at(-1), ['C', 'enable', 0]);
    assert.deepEqual(events.at(-1), ['highlight', null]);
    assert.equal(effect.dimmedSymbols.size, 0); assert.ok(reel.stopped); assert.ok(effect.soundStopped);
    reel.started = false; effect._playNearWinEffect(1); assert.equal(reel.started, false);
    effect.isFastStopped = false; effect.dimmedSymbols.add(normal); effect._stopNearWinEffect();
    assert.deepEqual(calls.at(-1), ['C', 'enable', 0.2]);
});

test('near-win reel reparenting is optional and restores the original parent and sibling order', () => {
    const content = nearWinFiles().find(file => file.filePath.endsWith('/SlotTableModule9691.ts')).content;
    assert.ok(content.includes('@property(Node) highlightNearwin: Node = null;'));
    class Base {
        syncTable() {} onReelStopExtend() {} onChangeStateExtend() {}
        resetAllEffectAndTasks() {} unregisterEvents() {} registerEvents() {}
    }
    const moves = [];
    const states = { START: 1, STOPPING_IMMEDIATELY: 2 };
    const Probe = classProbe(content, Base, { TableSpinState: states, TABLE_EVENT_9691: { STOP_NEAR_WIN: 'stop', HIGHLIGHT_NEAR_WIN_REEL: 'highlight' }, eno: { changeParent(node, parent) { moves.push([node, parent]); node.parent = parent; } } });
    const parent = { isValid: true };
    const makeReel = index => ({ isValid: true, node: { isValid: true, parent, getSiblingIndex: () => index, setSiblingIndex(value) { this.sibling = value; } } });
    const reels = [makeReel(2), makeReel(4)];
    const events = [];
    const table = Object.assign(new Probe(), { reels, table: { isValid: true, worldPosition: 'position', worldRotation: 'rotation', worldScale: 'scale' }, node: { emit(...args) { events.push(args); }, off() {} } });
    table.highlightNearWinReel(0); assert.equal(moves.length, 0);
    table.highlightNearwin = { isValid: false }; table.highlightNearWinReel(0); assert.equal(moves.length, 0);
    const holder = { isValid: true, parent: null, setWorldPosition(value) { this.position = value; }, setWorldRotation(value) { this.rotation = value; }, setWorldScale(value) { this.scale = value; } };
    table.highlightNearwin = holder;
    for (const hook of [() => table.onReelStopExtend(0), () => table.onChangeStateExtend(states.START), () => table.onChangeStateExtend(states.STOPPING_IMMEDIATELY), () => table.syncTable(), () => table.resetAllEffectAndTasks(), () => table.unregisterEvents(), () => table.highlightNearWinReel(null)]) {
        table.highlightNearWinReel(0);
        assert.equal(reels[0].node.parent, holder);
        const count = moves.length; table.highlightNearWinReel(0); assert.equal(moves.length, count);
        assert.equal(holder.position, 'position'); assert.equal(holder.rotation, 'rotation'); assert.equal(holder.scale, 'scale');
        hook(); assert.equal(reels[0].node.parent, parent); assert.equal(reels[0].node.sibling, 2);
    }
    assert.ok(events.some(args => args[0] === 'stop'));
    table.highlightNearWinReel(0); table.highlightNearWinReel(1);
    assert.equal(reels[0].node.parent, parent); assert.equal(reels[1].node.parent, holder);
    table.highlightNearWinReel(null); assert.equal(reels[1].node.parent, parent); assert.equal(reels[1].node.sibling, 4);
    holder.parent = reels[0].node; const count = moves.length;
    table.highlightNearWinReel(0); table.highlightNearWinReel(99); assert.equal(moves.length, count);
    holder.parent = null;
    table.highlightNearWinReel(0); reels[0].isValid = false;
    assert.doesNotThrow(() => table.restoreNearWinReel()); assert.equal(table.nearWinReel, null);
});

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

test('Spine button template rotates clockwise, speeds up hover and cleans up hold/delay tasks', () => {
    for (const sourceType of ['scene', 'fire']) {
        const files = nearWinFiles(sourceType);
        const content = files.find(file => file.filePath.endsWith('/SlotButtonSpine9691.ts')).content;
        assert.ok(content.includes('BTN_SPIN_ANIM.PRESS_STOP'));
        assert.ok(!content.includes('playAnimHover():'));
        const calls = [], callbacks = [], stopped = [];
        const tween = target => {
            const action = { stop() { stopped.push(target); } };
            return { delay(value) { calls.push(['delay', value]); return this; }, call(callback) { callbacks.push(callback); return this; },
                by(duration, value) { calls.push(['rotate', duration, value]); return this; }, repeatForever() { return this; }, start() { return action; } };
        };
        const Tween = { stopAllByTarget(target) { stopped.push(target); } };
        class Base { resetAllEffectAndTasks() { this.baseReset = true; } unscheduleAllCallbacks() { this.unscheduled = true; } }
        const states = { NORMAL: 0, HOVER: 1, SPINNING: 2 };
        const Probe = classProbe(content, Base, { tween, Tween, cc: { tween, Tween }, SPIN_BUTTON_STATE_ENUM: states, BTN_SPIN_ANIM: { PRESS_STOP: 'press-stop' } });
        const button = Object.assign(new Probe(), { arrow: { active: false }, node: {}, lastState: states.NORMAL, speedRotate: 2, animIdle: 'idle', animHolder: 'hold', spineHover: { node: { active: true } },
            spineBtnSpin: { animation: 'stop', setAnimation(...args) { calls.push(['set', ...args]); }, addAnimation(...args) { calls.push(['add', ...args]); } } });
        button.rotateIcon(); assert.deepEqual(calls.at(-1), ['rotate', 1, { angle: -360 }]);
        const stopCount = stopped.length;
        button.lastState = states.HOVER; button.rotateIcon(); assert.deepEqual(calls.at(-1), ['rotate', 0.5, { angle: -360 }]);
        assert.equal(stopped.length, stopCount + 1); assert.equal(stopped.at(-1), button.arrow);
        button.playAnimIdle(); assert.ok(calls.some(call => call[0] === 'set' && call[2] === 'press-stop')); assert.ok(calls.some(call => call[0] === 'delay' && call[1] === 0.3));
        button.playHoldAnim(); assert.equal(button.isHolding, true); assert.equal(button.arrow.active, false); assert.equal(button.arrowDelay, null);
        callbacks.shift()(); assert.equal(button.arrow.active, false);
        button.cancelHoldAnim(); assert.equal(button.isHolding, false); assert.equal(button.arrow.active, true);
        button.lastState = states.SPINNING;
        button.rotateIcon(); assert.equal(button.arrow.active, false);
        const before = calls.length; button.playHoldAnim(); button.playAnimIdle(); assert.equal(calls.length, before);
        button.resetAllEffectAndTasks(); assert.ok(button.baseReset); assert.ok(button.unscheduled); assert.equal(button.isHolding, false); assert.equal(button.arrowDelay, null);
        assert.ok(stopped.includes(button.arrow)); assert.ok(stopped.includes(button.node));
        button.arrow = null; assert.doesNotThrow(() => button.rotateIcon());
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
