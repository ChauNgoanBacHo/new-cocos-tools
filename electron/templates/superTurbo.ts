export function createSuperTurboFiles(gameId: string) {
    return [
        { folder: 'Gui', name: `TurboButton${gameId}`, content: `import { _decorator, sys } from 'cc';
import { GameLogicUIEvents, TurboButton } from '../../../../cc-common/cc30-slot-module/SlotModuleExport';
import { SuperTurboContext${gameId} } from '../Core/SuperTurboContext${gameId}';
// import { SOUND_CONFIG } from '../DataConfig/SoundConfig${gameId}';

const { ccclass } = _decorator;
const SUPER_TURBO_STORAGE_KEY = 'superTurboValueWithGame';

@ccclass('TurboButton${gameId}')
export class TurboButton${gameId} extends TurboButton {
    @eno.inject(SuperTurboContext${gameId}) superTurboContext: SuperTurboContext${gameId} = null;

    onLoadExtend(): void {
        this.loadSuperTurboCache();
        super.onLoadExtend();
    }

    onTurboActive(active: boolean): void {
        if (!active) {
            this.setSuperTurboActive(false);
        }
        super.onTurboActive(active);
    }

    onTurboClick(): void {
        if (!this.turboModel.active) {
            super.onTurboClick();
            return;
        }
        if (!this.isSuperTurbo()) {
            // this.soundPlayer?.playSfx(SOUND_CONFIG.BTN_SUPERTURBO_ON);
            this.setSuperTurboActive(true);
            this.gameLogic.emit(GameLogicUIEvents.TURBO_BUTTON_CANCEL);
            this.onTurboActive(true);
            return;
        }
        super.onTurboClick();
    }

    isSuperTurbo(): boolean {
        return this.superTurboContext.isActive();
    }

    private setSuperTurboActive(active: boolean): void {
        this.superTurboContext.setActive(active);
        this.saveSuperTurboCache();
    }

    private loadSuperTurboCache(): void {
        const cache = this.readSuperTurboCache();
        this.superTurboContext.setActive(cache[this.gameLogic.getGameId()] === true);
    }

    private readSuperTurboCache(): Record<string, boolean> {
        try {
            const cache = JSON.parse(sys.localStorage.getItem(SUPER_TURBO_STORAGE_KEY) || '{}');
            return cache && typeof cache === 'object' && !Array.isArray(cache) ? cache : {};
        } catch (_error) {
            return {};
        }
    }

    private saveSuperTurboCache(): void {
        if (this.gameSettings.isTrialMode) {
            return;
        }
        const cache = this.readSuperTurboCache();
        cache[this.gameLogic.getGameId()] = this.isSuperTurbo();
        try {
            sys.localStorage.setItem(SUPER_TURBO_STORAGE_KEY, JSON.stringify(cache));
        } catch (_error) {
            // Storage may be unavailable; the current session can still switch speeds.
        }
    }
}
` },
        { folder: 'Gui', name: `TurboButtonSwitcher${gameId}`, content: `import { _decorator, Node } from 'cc';
import { BUTTON_STATE, TurboButtonSwitcher } from '../../../../cc-common/cc30-slot-module/SlotModuleExport';
import { SuperTurboContext${gameId} } from '../Core/SuperTurboContext${gameId}';
const { ccclass, property } = _decorator;

@ccclass('TurboButtonSwitcher${gameId}')
export class TurboButtonSwitcher${gameId} extends TurboButtonSwitcher {
    @property(Node) superTurboButton: Node = null;
    @eno.inject(SuperTurboContext${gameId}) superTurboContext: SuperTurboContext${gameId} = null;

    onTurboActive(active: boolean): void {
        this.activeButton?.emit('TURBO_BUTTON_STATE_CHANGE', BUTTON_STATE.NORMAL);
        const isSuperTurbo = active && this.superTurboContext.isActive();
        this.buttonOff.active = !active;
        this.buttonOn.active = active && (!isSuperTurbo || !this.superTurboButton);
        if (this.superTurboButton) {
            this.superTurboButton.active = isSuperTurbo;
        }
        this.activeButton = isSuperTurbo && this.superTurboButton
            ? this.superTurboButton
            : active ? this.buttonOn : this.buttonOff;
    }
}
` },
        { folder: 'Core', name: `SuperTurboContext${gameId}`, content: `export class SuperTurboContext${gameId} {
    readonly reelSpeedRate: number;
    private active: boolean = false;

    constructor(reelSpeedRate: number = 3) {
        this.reelSpeedRate = reelSpeedRate;
    }

    setActive(active: boolean): void {
        this.active = active;
    }

    isActive(): boolean {
        return this.active;
    }

    getDuration(normalDuration: number, superTurboDuration: number = 0): number {
        return this.active ? superTurboDuration : normalDuration;
    }
}
` },
        { folder: 'Core', name: `GameInit${gameId}`, content: `import { _decorator } from 'cc';
import { GameInit } from '../../../../cc-common/cc30-slot-module/SlotModuleExport';
import { SuperTurboContext${gameId} } from './SuperTurboContext${gameId}';
const { ccclass } = _decorator;

@ccclass('GameInit${gameId}')
export class GameInit${gameId} extends GameInit {
    setupDependencyInjection(): void {
        super.setupDependencyInjection();
        const gameId = this['_gameConfig'].GAME_ID;
        eno.provide(SuperTurboContext${gameId}, new SuperTurboContext${gameId}(), gameId);
    }
}
` },
    ];
}
