'use strict';

const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');
const NAME = 'slot-utilities';
const checker = require('./checker');
let busy = false;
const request = (channel, method, ...args) => Editor.Message.request(channel, method, ...args);
const roots = () => request('scene', 'execute-scene-script', { name: NAME, method: 'prefabRoots', args: [] });

async function exclusive(task) {
    if (busy) throw new Error('Another operation is running.');
    busy = true;
    try { return await task(); } finally { busy = false; }
}

function folderUrl(value) {
    const url = String(value || '').trim().replace(/\/+$/, '');
    if (!url.startsWith('db://assets/') || url.split('/').some(part => part === '..' || part === '.') || /[?*\[\]{}\\]/.test(url)) {
        throw new Error('Choose a subfolder under db://assets/. Project-wide conversion is disabled.');
    }
    return url;
}

async function currentGameFolder() {
    const mode = await request('scene', 'query-scene-mode');
    if (String(mode).toLowerCase().includes('prefab')) throw new Error('Exit Prefab Mode and open the target game scene.');
    const uuid = await request('scene', 'query-current-scene');
    if (typeof uuid !== 'string' || !uuid) throw new Error('Open and save the target game scene first.');
    const info = await request('asset-db', 'query-asset-info', uuid);
    if (!info?.url?.endsWith('.scene')) throw new Error('The current scene is not a saved project scene.');
    return folderUrl(info.url.slice(0, info.url.lastIndexOf('/')));
}

function spriteFrameMeta(meta) {
    return Object.values(meta?.subMetas || {}).find(sub => sub.importer === 'sprite-frame' && typeof sub.uuid === 'string');
}

function spriteFrameReady(meta) {
    const frame = spriteFrameMeta(meta);
    return Boolean(frame && meta.userData?.redirect === frame.uuid && meta.userData.fixAlphaTransparencyArtifacts === false);
}

exports.methods = {
    fixNullAnchors() {
        return exclusive(async () => {
            const root = await currentGameFolder();
            const result = await require('./anchor-fix').fixGameAnchors({ root, project: Editor.Project.path, request });
            console.log(`[Slot Utilities] Fixed ${result.coordinates} null anchor coordinate(s) in ${result.components} UITransform(s), ${result.changed}/${result.scanned} asset(s).${result.backup ? ' Backup: ' + result.backup : ''}`);
            for (const error of result.errors) console.error(`[Slot Utilities] ${error}`);
            if (result.reopenScene) console.warn('[Slot Utilities] Reopen the current scene to load fixed anchors before editing or saving it.');
            return result;
        });
    },
    open() { Editor.Panel.open(NAME); },
    openAutoAtlas() { Editor.Panel.open(`${NAME}.auto-atlas`); },
    createAutoAtlases(value) {
        return exclusive(async () => {
            const url = folderUrl(value);
            const parent = await request('asset-db', 'query-asset-info', url);
            if (!parent?.isDirectory || parent.readonly) throw new Error('Choose a writable project folder.');
            const assets = await request('asset-db', 'query-assets', { pattern: `${url}/*`, importer: 'directory' });
            const isDirectChild = (parentUrl, assetUrl) => typeof assetUrl === 'string' && assetUrl.startsWith(parentUrl + '/') && !assetUrl.slice(parentUrl.length + 1).includes('/');
            const children = assets.filter(info => info.isDirectory && !info.readonly && isDirectChild(url, info.url));
            const result = { childFolders: children.length, created: [], skipped: [], errors: [] };
            for (const child of children) {
                const target = `${child.url}/auto-atlas.pac`;
                try {
                    const existing = await request('asset-db', 'query-assets', { pattern: `${child.url}/*`, importer: 'auto-atlas' });
                    const atlas = existing.find(info => isDirectChild(child.url, info.url));
                    if (atlas) { result.skipped.push(atlas.url); continue; }
                    if (await request('asset-db', 'query-asset-info', target)) { result.skipped.push(target); continue; }
                    // Let Creator's importer initialize the UUID, meta and current default settings.
                    const created = await request('asset-db', 'create-asset', target, JSON.stringify({ __type__: 'cc.SpriteAtlas' }, null, 2), { overwrite: false });
                    if (!created?.uuid) throw new Error('Asset Database did not create the atlas.');
                    const meta = await request('asset-db', 'query-asset-meta', created.uuid);
                    if (meta?.importer !== 'auto-atlas') throw new Error('Asset was created but AutoAtlas import could not be verified. Inspect it in Assets before retrying.');
                    result.created.push(target);
                } catch (error) { result.errors.push(`${target}: ${error.message}`); }
            }
            return result;
        });
    },
    async listImageFolders() {
        const root = await currentGameFolder();
        const assets = await request('asset-db', 'query-assets', { pattern: `${root}/**`, importer: 'directory' });
        const folders = assets.filter(info => info.isDirectory && !info.readonly && info.url.startsWith(root + '/'))
            .map(info => ({ uuid: info.uuid, url: info.url }))
            .sort((left, right) => left.url.localeCompare(right.url));
        return { root, folders };
    },
    async validateImageFolder(value) {
        if (typeof value !== 'string' || !value.trim()) throw new Error('Select a folder in Assets.');
        const info = await request('asset-db', 'query-asset-info', value);
        if (!info?.isDirectory || !info.file) throw new Error('Choose a folder, not an image or another asset.');
        return exports.methods.resolveImageFolder(info.file);
    },
    async resolveImageFolder(selectedPath) {
        const assets = fs.realpathSync(path.join(Editor.Project.path, 'assets'));
        const selected = fs.realpathSync(selectedPath);
        const relative = path.relative(assets, selected);
        if (!relative || !require('./check-worker').inside(assets, selected) || !fs.statSync(selected).isDirectory()) {
            throw new Error('Choose an image subfolder inside this project assets folder.');
        }
        const url = folderUrl(`db://assets/${relative.split(path.sep).join('/')}`);
        const info = await request('asset-db', 'query-asset-info', url);
        if (!info?.isDirectory) throw new Error('Folder is not imported yet. Wait for Asset Database to finish importing.');
        return url;
    },
    checkStatus() { return checker.status(); },
    stopChecks() {
        const result = checker.stop();
        console.log('[Slot Utilities] TS / ESLint stopped.');
        return result;
    },
    async startCurrentScene() {
        const mode = await request('scene', 'query-scene-mode');
        if (String(mode).toLowerCase().includes('prefab')) throw new Error('Exit Prefab Mode and open the target scene.');
        const uuid = await request('scene', 'query-current-scene');
        if (typeof uuid !== 'string' || !uuid) throw new Error('Open and save a scene before starting TS / ESLint.');
        const info = await request('asset-db', 'query-asset-info', uuid);
        if (!info?.url?.endsWith('.scene') || !info.file) throw new Error('The current scene is not a saved project scene.');
        const sceneFolder = info.url.slice(0, info.url.lastIndexOf('/'));
        const scriptsUrl = `${sceneFolder}/scripts`;
        const scripts = await request('asset-db', 'query-asset-info', scriptsUrl);
        const folder = scripts?.isDirectory ? scriptsUrl : sceneFolder;
        const result = await exports.methods.startChecks({ folder, typescript: true, eslint: true, watch: true });
        console.log(`[Slot Utilities] Watching TS / ESLint: ${folder}. Use Extensions > Slot Utilities > Stop TS + ESLint to stop.`);
        return result;
    },
    async disconnectFromMenu() {
        const result = await exports.methods.disconnect();
        console.log(`[Slot Utilities] Disconnected ${result.disconnected} prefab instance(s); ${result.remaining} remain. Review and save the scene manually.`);
        for (const error of result.errors) console.error(`[Slot Utilities] ${error}`);
        return result;
    },
    async startChecks(input) {
        const url = folderUrl(input?.folder);
        const info = await request('asset-db', 'query-asset-info', url);
        if (!info?.isDirectory || !info.file) throw new Error('Choose a source folder in Assets.');
        const project = fs.realpathSync(Editor.Project.path);
        const source = fs.realpathSync(info.file);
        const assetsRoot = fs.realpathSync(path.join(project, 'assets'));
        if (!require('./check-worker').inside(assetsRoot, source)) throw new Error('Source must be inside project assets.');
        return checker.start({ project, source, typescript: input.typescript === true, eslint: input.eslint === true, watch: input.watch === true, nodePath: String(input.nodePath || '') });
    },
    disconnect() {
        return exclusive(async () => {
            const mode = await request('scene', 'query-scene-mode');
            if (String(mode).toLowerCase().includes('prefab')) throw new Error('Exit Prefab Mode and open the target scene.');
            const initial = await roots();
            const result = { disconnected: 0, errors: [] };
            // Requery after each unlink: the editor materializes and updates nested instances.
            const attempted = new Set();
            while (true) {
                const current = await roots();
                if (current.scene !== initial.scene) throw new Error('Scene changed. Operation stopped; inspect the scene before saving.');
                const next = current.roots.find(root => !attempted.has(root.uuid));
                if (!next) break;
                attempted.add(next.uuid);
                try {
                    await request('scene', 'unlink-prefab', next.uuid, false);
                    const after = await roots();
                    if (after.roots.some(root => root.uuid === next.uuid)) throw new Error('Editor did not disconnect this instance.');
                    result.disconnected++;
                } catch (error) {
                    result.errors.push(`${next.name}: ${error.message} Stopped; inspect the scene before retrying.`);
                    break;
                }
            }
            result.remaining = (await roots()).roots.length;
            return result;
        });
    },
    convertImages(value) {
        return exclusive(async () => {
            const url = folderUrl(value);
            const folder = await request('asset-db', 'query-asset-info', url);
            if (!folder || !folder.isDirectory) throw new Error('Folder not found in Asset Database.');
            const assets = await request('asset-db', 'query-assets', { pattern: `${url}/**/*`, importer: 'image' });
            const images = assets.filter(asset => asset.importer === 'image' && asset.url.startsWith(url + '/') && !asset.uuid.includes('@') && !asset.readonly);
            const originals = [];
            for (const image of images) {
                const meta = await request('asset-db', 'query-asset-meta', image.uuid);
                if (!meta || meta.importer !== 'image') throw new Error(`Cannot read image meta: ${image.url}`);
                originals.push({ uuid: image.uuid, url: image.url, meta });
            }
            const backup = path.join(Editor.Project.path, 'temp', NAME, `${Date.now()}-${randomBytes(12).toString('hex')}-metas.json`);
            fs.mkdirSync(path.dirname(backup), { recursive: true });
            fs.writeFileSync(backup, JSON.stringify(originals, null, 2));
            const result = { totalImages: images.length, converted: 0, unchanged: 0, errors: [], backup };
            for (const image of originals) {
                const meta = JSON.parse(JSON.stringify(image.meta));
                if (spriteFrameReady(meta)) {
                    result.unchanged++;
                    continue;
                }
                // Existing images can retain their initial type; redirect selects the active subasset.
                const frameUuid = spriteFrameMeta(meta)?.uuid || `${image.uuid}@f9941`;
                meta.userData = { ...meta.userData, type: 'sprite-frame', redirect: frameUuid, fixAlphaTransparencyArtifacts: false };
                try {
                    await request('asset-db', 'save-asset-meta', image.uuid, JSON.stringify(meta));
                    await request('asset-db', 'reimport-asset', image.uuid);
                    let imported = await request('asset-db', 'query-asset-meta', image.uuid);
                    for (let attempt = 0; attempt < 4 && !spriteFrameReady(imported); attempt++) {
                        await new Promise(resolve => setTimeout(resolve, 80));
                        imported = await request('asset-db', 'query-asset-meta', image.uuid);
                    }
                    if (!spriteFrameReady(imported)) {
                        throw new Error(`SpriteFrame verification failed: redirect=${imported?.userData?.redirect || 'none'}, frame=${spriteFrameMeta(imported)?.uuid || 'missing'}, fixAlpha=${imported?.userData?.fixAlphaTransparencyArtifacts}.`);
                    }
                    result.converted++;
                } catch (error) {
                    let restoration = '';
                    try {
                        await request('asset-db', 'save-asset-meta', image.uuid, JSON.stringify(image.meta));
                        await request('asset-db', 'reimport-asset', image.uuid);
                    } catch (restoreError) { restoration = ` Restore failed: ${restoreError.message}. Use backup ${backup}`; }
                    result.errors.push(`${image.url}: ${error.message}${restoration}`);
                }
            }
            return result;
        });
    },
};
exports.load = function () {};
exports.unload = function () { checker.stop(); };
