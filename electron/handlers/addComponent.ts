import { ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { extractGameIdFromScenePath, getUuidReplacementPairs } from './sceneKit';
import { createSuperTurboFiles } from '../templates/superTurbo';
import type { AddComponentRequest, AddComponentResult, SuperTurboRef } from '../../src/features/game-layer/types';
import { SUPER_TURBO_COMPONENTS } from '../../src/features/game-layer/types';

const COMPONENTS = SUPER_TURBO_COMPONENTS;

function findGamePrefabs(root: string): string[] {
    const files: string[] = [];
    const excluded = new Set(['scripts', 'node_modules', 'library', 'temp', 'build']);
    function walk(dir: string) {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
            if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
            const filePath = path.join(dir, entry.name);
            if (entry.isDirectory() && !excluded.has(entry.name)) walk(filePath);
            else if (entry.isFile() && /\.prefab$/i.test(entry.name)) files.push(filePath);
        }
    }
    walk(root);
    return files;
}

function ensureInsideProject(root: string, filePath: string) {
    let existing = filePath;
    while (!fs.existsSync(existing)) existing = path.dirname(existing);
    const relative = path.relative(root, fs.realpathSync(existing));
    if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        throw new Error(`Path is outside the selected game: ${filePath}`);
    }
}

export function addSuperTurbo(request: AddComponentRequest): AddComponentResult {
    if (request?.feature !== 'super-turbo') throw new Error('Please select Super Turbo.');
    const scenePath = path.resolve(String(request.scenePath || '').trim());
    if (!/\.scene$/i.test(scenePath) || !fs.existsSync(scenePath)) throw new Error('Choose an existing Cocos 3.x .scene file.');
    const gameId = extractGameIdFromScenePath(scenePath);
    if (!gameId) throw new Error('Cannot detect game ID from the scene path.');
    JSON.parse(fs.readFileSync(scenePath, 'utf8'));
    const root = fs.realpathSync(path.dirname(scenePath));
    const baseUuids = {} as Record<SuperTurboRef, string>;
    for (const component of COMPONENTS) {
        const value = request.uuids?.[component];
        const uuid = typeof value === 'string' ? value.trim() : '';
        if (typeof uuid !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(uuid)) {
            throw new Error(`${component} UUID must be a full UUID, not a file path.`);
        }
        baseUuids[component] = uuid.toLowerCase();
    }
    if (new Set(Object.values(baseUuids)).size !== COMPONENTS.length) throw new Error('Each component must have a different UUID.');
    const targetPaths = [fs.realpathSync(scenePath), ...findGamePrefabs(root)];
    const snapshots = new Map<string, string | null>();
    const changes = new Map<string, string>();
    const remember = (filePath: string) => {
        ensureInsideProject(root, filePath);
        if (!snapshots.has(filePath)) snapshots.set(filePath, fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null);
        return snapshots.get(filePath)!;
    };
    const result: AddComponentResult = { gameId, files: [], refs: [], warnings: [] };
    const uuids = new Map<string, string>();

    for (const file of createSuperTurboFiles(gameId)) {
        const filePath = path.join(root, 'scripts', file.folder, `${file.name}.ts`);
        const current = remember(filePath);
        const changed = current !== file.content;
        if (changed) changes.set(filePath, file.content);
        result.files.push({ filePath, status: current === null ? 'created' : changed ? 'updated' : 'exists' });
        const metaPath = `${filePath}.meta`;
        const existingMeta = remember(metaPath);
        let uuid: string;
        if (existingMeta !== null) {
            uuid = JSON.parse(existingMeta).uuid;
            if (typeof uuid !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(uuid)) throw new Error(`Invalid script UUID: ${metaPath}`);
        } else {
            uuid = randomUUID();
            changes.set(metaPath, JSON.stringify({ ver: '4.0.23', importer: 'typescript', imported: true, uuid, files: [], subMetas: {}, userData: {} }, null, 2) + '\n');
        }
        uuids.set(file.name, uuid);
        result.files.push({ filePath: metaPath, status: existingMeta === null ? 'created' : 'exists' });
    }

    // Plan matching component types across the selected scene and game-local prefabs.
    for (const component of COMPONENTS) {
        const uuid = uuids.get(`${component}${gameId}`)!;
        const pairs = getUuidReplacementPairs(baseUuids[component], uuid);
        const existingTypes = new Set([uuid, ...pairs.map(pair => pair.to)]);
        let found = false;
        for (const filePath of targetPaths) {
            const original = remember(filePath);
            const current = changes.get(filePath) ?? original!;
            let replacements = 0;
            let alreadyLinked = 0;
            const next = current.replace(/("__type__"\s*:\s*")([^"\\]+)(")/g, (match, prefix: string, value: string, suffix: string) => {
                const pair = pairs.find(item => item.from === value);
                if (pair) {
                    replacements += 1;
                    return `${prefix}${pair.to}${suffix}`;
                }
                if (existingTypes.has(value)) alreadyLinked += 1;
                return match;
            });
            if (!replacements && !alreadyLinked) continue;
            if (!Array.isArray(JSON.parse(current))) throw new Error(`Invalid serialized scene/prefab: ${filePath}`);
            found = true;
            if (next !== current) changes.set(filePath, next);
            result.refs.push({ component, filePath, replacements });
        }
        if (!found) throw new Error(`${component}: no matching script component in the selected scene or game prefabs. Expected UUID ${baseUuids[component]}.`);
    }

    result.warnings.push('Tạo thêm 1 node Super Turbo Button trong Display và ref vào thuộc tính superTurboButton của TurboButtonSwitcher.');

    for (const [filePath, original] of snapshots) {
        const current = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;
        if (current !== original) throw new Error(`File changed while preparing the feature: ${filePath}. Try again.`);
    }
    const attempted: string[] = [];
    try {
        for (const [filePath, content] of changes) {
            fs.mkdirSync(path.dirname(filePath), { recursive: true });
            attempted.push(filePath);
            fs.writeFileSync(filePath, content, 'utf8');
        }
    } catch (error) {
        const failed: string[] = [];
        for (const filePath of attempted.reverse()) {
            try {
                const original = snapshots.get(filePath);
                if (original === null) fs.rmSync(filePath, { force: true });
                else fs.writeFileSync(filePath, original!, 'utf8');
            } catch { failed.push(filePath); }
        }
        throw new Error(`${error instanceof Error ? error.message : 'Write failed.'} ${failed.length ? `Could not restore: ${failed.join(', ')}` : 'File changes were rolled back.'}`);
    }
    return result;
}

export function registerAddComponentHandlers() {
    ipcMain.handle('add-component:create', (_event, request: AddComponentRequest) => addSuperTurbo(request));
}
