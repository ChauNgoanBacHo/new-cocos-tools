export type BigWinTemplateMode = 'step-by-step' | 'skip-to-final';

export type SuperTurboRef = 'TurboButton' | 'TurboButtonSwitcher' | 'GameInit';

export const SUPER_TURBO_COMPONENTS: SuperTurboRef[] = ['TurboButton', 'TurboButtonSwitcher', 'GameInit'];

export interface AddComponentRequest {
    feature: 'super-turbo';
    scenePath: string;
    uuids: Record<SuperTurboRef, string>;
}

export interface AddComponentResult {
    gameId: string;
    files: Array<{ filePath: string; status: 'created' | 'updated' | 'exists' }>;
    refs: Array<{ component: SuperTurboRef; filePath: string; replacements: number }>;
    warnings: string[];
}
