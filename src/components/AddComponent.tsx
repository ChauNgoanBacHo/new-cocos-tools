import { useEffect, useRef, useState } from 'react';
import DisconnectPrefabNotice from './DisconnectPrefabNotice';
import { useStoredState } from '../hooks/useStoredState';
import type { AddComponentResult, SuperTurboRef } from '../features/game-layer/types';
import { SUPER_TURBO_COMPONENTS } from '../features/game-layer/types';

const REF_NAMES = SUPER_TURBO_COMPONENTS;
const DEFAULT_UUIDS: Record<SuperTurboRef, string> = {
    TurboButton: 'f4381fc6-9f24-4ff6-9471-f49a2e39fbf1',
    TurboButtonSwitcher: '9af5336b-738e-4ca0-b133-7f9bdc063d4e',
    GameInit: '7a13c83b-5d2e-47a6-8096-ffbaa8d0497a',
};
const inputClass = 'min-w-0 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 font-mono text-xs text-slate-800 outline-none focus:border-[#7d6df7] dark:border-white/5 dark:bg-[#1b2029] dark:text-zinc-100';
const labelClass = 'break-words text-left text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400';

function FilePathInput({ id, label, value, onChange, onBrowse }: {
    id: string; label: string; value: string;
    onChange: (value: string) => void; onBrowse: () => void;
}) {
    return (
        <div className="grid min-w-0 items-center gap-2 sm:grid-cols-[170px_minmax(0,1fr)] sm:gap-4">
            <label htmlFor={id} className={labelClass}>{label} <span aria-hidden="true" className="text-red-500">*</span></label>
            <div className="flex min-w-0 gap-2">
                <input id={id} aria-label={label} className={inputClass} value={value} onChange={(event) => onChange(event.target.value)} spellCheck={false} required />
                <button type="button" onClick={onBrowse} title={`Choose ${label}`} aria-label={`Choose ${label}`}
                    className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition-all hover:border-[#7d6df7]/20 hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/5 dark:bg-[#1b2029] dark:text-zinc-400 dark:hover:bg-[#232938] dark:hover:text-zinc-200">
                    <svg className="h-4.5 w-4.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 7.5A1.75 1.75 0 015.5 5.75h4l1.5 1.75h7a1.75 1.75 0 011.75 1.75v7A1.75 1.75 0 0118 18H5.5a1.75 1.75 0 01-1.75-1.75v-8.75z" />
                    </svg>
                </button>
            </div>
        </div>
    );
}

export default function AddComponent() {
    const [scenePath, setScenePath] = useStoredState<string>('add-component-scene-path', '');
    const [uuids, setUuids, uuidsReady] = useStoredState<Record<SuperTurboRef, string>>('add-component-super-turbo-uuids', DEFAULT_UUIDS);
    const defaultsRestored = useRef(false);
    useEffect(() => {
        if (!uuidsReady || defaultsRestored.current) return;
        defaultsRestored.current = true;
        setUuids((current) => {
            const next = { ...current };
            for (const name of REF_NAMES) {
                if (!next[name]?.trim()) next[name] = DEFAULT_UUIDS[name];
            }
            return next;
        });
    }, [uuidsReady, setUuids]);
    const [feature, setFeature] = useState('super-turbo');
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<AddComponentResult | null>(null);
    const [error, setError] = useState('');
    const resetResult = () => { setResult(null); setError(''); };
    const changeScene = (value: string) => {
        setScenePath(value);
        resetResult();
    };
    const changeUuid = (name: SuperTurboRef, value: string) => {
        setUuids((previous) => ({ ...previous, [name]: value }));
        resetResult();
    };
    const browse = async () => {
        try {
            const value = await window.electronAPI.sceneKit.selectSourceFile('scene');
            if (!value) return;
            changeScene(value);
        } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not open the file picker.'); }
    };
    const create = async () => {
        setBusy(true);
        resetResult();
        try {
            setResult(await window.electronAPI.addComponent.create({ feature: 'super-turbo', scenePath, uuids }));
        } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not add the component.'); }
        finally { setBusy(false); }
    };

    return (
        <div>
            <div className="mb-6 border-b border-slate-200 pb-4 text-left dark:border-zinc-700">
                <h2 className="text-2xl font-bold text-[#9b8cff]">Add Component</h2>
            </div>
            <div className="mb-6">
                <DisconnectPrefabNotice />
            </div>
            <form className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_18px_36px_rgba(148,163,184,0.16)] dark:border-white/5 dark:bg-[#2b3140] dark:shadow-[0_18px_36px_rgba(10,12,18,0.28)]" onSubmit={(event) => { event.preventDefault(); void create(); }}>
                <fieldset disabled={busy} className="m-0 min-w-0 space-y-6 border-0 p-6 disabled:opacity-60">
                    <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5 dark:border-zinc-600">
                        <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-[#b7a8ff]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h8M8 12h8M8 17h5M4.5 5.5h15v13h-15v-13z" />
                        </svg>
                        <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-zinc-300">Component Setup</h3>
                    </div>
                    <div className="grid items-center gap-2 sm:grid-cols-[170px_minmax(0,1fr)] sm:gap-4">
                        <label htmlFor="add-component-feature" className={labelClass}>Feature</label>
                        <select id="add-component-feature" className={inputClass} value={feature} onChange={(event) => { setFeature(event.target.value); resetResult(); }}>
                            <option value="super-turbo">Super Turbo</option>
                        </select>
                    </div>
                    <FilePathInput id="add-component-scene" label="Scene Path (Cocos 3.x)" value={scenePath} onChange={changeScene} onBrowse={() => void browse()} />
                    <div className="space-y-4">
                        {REF_NAMES.map((name) => (
                            <div key={name} className="grid min-w-0 items-center gap-2 sm:grid-cols-[170px_minmax(0,1fr)] sm:gap-4">
                                <label htmlFor={`add-component-${name}`} className={labelClass}>{name} UUID <span aria-hidden="true" className="text-red-500">*</span></label>
                                <input id={`add-component-${name}`} aria-label={`${name} UUID`} className={`${inputClass} font-mono text-xs`} value={uuids[name]} onChange={(event) => changeUuid(name, event.target.value)} spellCheck={false} required />
                            </div>
                        ))}
                    </div>
                    <div className="flex">
                        <button type="submit" disabled={busy || !scenePath.trim() || REF_NAMES.some((name) => !uuids[name]?.trim())}
                            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#7d6df7] px-6 py-3.5 text-sm font-bold text-white shadow-sm shadow-[#7d6df7]/25 transition-all hover:bg-[#9387ff] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-zinc-700 dark:disabled:text-zinc-500">
                            <svg className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
                            </svg>
                            {busy ? 'Adding...' : 'Add Super Turbo'}
                        </button>
                    </div>
                </fieldset>
            </form>
            {error && <div role="alert" className="mt-5 break-words rounded-lg border border-red-300 bg-red-50 p-3 text-left text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{error}</div>}
            {result && (
                <div className="mt-6 space-y-5 text-left" role="status">
                    <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">Super Turbo added · Game {result.gameId}</div>
                    <ul className="m-0 list-none space-y-3 p-0">
                        {result.warnings.map((warning) => (
                            <li key={warning} className="flex items-start gap-3 rounded-lg border border-amber-400 border-l-[6px] bg-amber-50 p-5 text-lg font-bold leading-relaxed text-amber-950 dark:border-amber-500/60 dark:bg-amber-950/50 dark:text-amber-100">
                                <svg aria-hidden="true" className="mt-1 h-7 w-7 shrink-0 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.3 3.9 2.2 18a2 2 0 0 0 1.7 3h16.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
                                </svg>
                                <span className="min-w-0 break-words">{warning}</span>
                            </li>
                        ))}
                    </ul>
                    <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-zinc-700">
                        {result.refs.map((ref) => <div key={`${ref.component}:${ref.filePath}`} className="flex flex-wrap justify-between gap-2 text-xs text-slate-600 dark:text-zinc-300"><span className="min-w-0 break-all" title={ref.filePath}>{ref.component} · {ref.filePath.replace(/\\/g, '/').split('/').pop()}</span><span>{ref.replacements ? `${ref.replacements} UUID occurrence(s) replaced` : 'Already linked'}</span></div>)}
                    </div>
                    <ul className="m-0 list-none divide-y divide-slate-200 border-t border-slate-200 p-0 dark:divide-zinc-700 dark:border-zinc-700">
                        {result.files.map((file) => <li key={file.filePath} className="flex min-w-0 items-start justify-between gap-3 py-2.5 text-xs"><span className="break-all font-mono text-slate-600 dark:text-zinc-300">{file.filePath}</span><span className={`shrink-0 ${file.status === 'updated' ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-zinc-400'}`}>{file.status === 'created' ? 'Created' : file.status === 'updated' ? 'Updated' : 'Unchanged'}</span></li>)}
                    </ul>
                </div>
            )}
        </div>
    );
}
