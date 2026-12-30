'use strict';

const fs = require('fs');
const path = require('path');
const { randomBytes } = require('crypto');

// Keep the serialized file byte-for-byte except for the matching null literals.
function fixNullAnchorsText(source) {
    JSON.parse(source.replace(/^\uFEFF/, ''));
    const tokens = [...source.matchAll(/"(?:\\.|[^"\\])*"|null|true|false|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}\[\]:,]/g)];
    const replacements = [];
    let index = 0, components = 0;
    function value() {
        const token = tokens[index++];
        if (token[0] === '{') {
            const properties = new Map();
            while (tokens[index][0] !== '}') {
                const key = JSON.parse(tokens[index++][0]);
                index++; // colon; JSON was validated above
                properties.set(key, value());
                if (tokens[index][0] !== ',') break;
                index++;
            }
            index++;
            if (properties.get('__type__')?.value === 'cc.UITransform') {
                const anchor = properties.get('_anchorPoint')?.properties;
                let changed = false;
                for (const axis of ['x', 'y']) {
                    const coordinate = anchor?.get(axis);
                    if (coordinate?.value !== null) continue;
                    replacements.push(coordinate.start);
                    changed = true;
                }
                if (changed) components++;
            }
            return { properties };
        }
        if (token[0] === '[') {
            while (tokens[index][0] !== ']') {
                value();
                if (tokens[index][0] !== ',') break;
                index++;
            }
            index++;
            return {};
        }
        return { value: JSON.parse(token[0]), start: token.index };
    }
    value();
    let text = source;
    for (const start of replacements.sort((a, b) => b - a)) text = text.slice(0, start) + '0' + text.slice(start + 4);
    return { text, components, coordinates: replacements.length };
}

const inside = (root, file) => {
    const relative = path.relative(root, file);
    return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};

async function fixGameAnchors({ root, project, request }) {
    const scene = await request('scene', 'query-current-scene');
    const sceneInfo = await request('asset-db', 'query-asset-info', scene);
    if (!sceneInfo?.url?.endsWith('.scene') || sceneInfo.url.slice(0, sceneInfo.url.lastIndexOf('/')) !== root)
        throw new Error('Scene changed. Open the target game scene and retry.');
    const gameInfo = await request('asset-db', 'query-asset-info', root);
    if (!gameInfo?.isDirectory || gameInfo.readonly || !gameInfo.file) throw new Error('Game folder is not writable.');
    const gamePath = fs.realpathSync(gameInfo.file);
    if (!inside(fs.realpathSync(path.join(project, 'assets')), gamePath)) throw new Error('Game source must be a subfolder of project assets.');
    async function checkScene() {
        const [current, mode, dirty] = await Promise.all([
            request('scene', 'query-current-scene'), request('scene', 'query-scene-mode'), request('scene', 'query-dirty'),
        ]);
        if (current !== scene || String(mode).toLowerCase().includes('prefab')) throw new Error('Scene changed. Operation stopped.');
        if (dirty !== false) throw new Error('Save the current scene before fixing anchors. Unsaved changes were not modified.');
    }
    await checkScene();
    const groups = await Promise.all(['scene', 'prefab'].map(importer => request('asset-db', 'query-assets', { pattern: `${root}/**/*`, importer })));
    const candidates = new Map();
    for (const asset of [...groups.flat(), sceneInfo]) {
        if (!asset.readonly && typeof asset.url === 'string' && asset.url.startsWith(root + '/') && /\.(scene|prefab)$/i.test(asset.url)) candidates.set(asset.url, asset);
    }
    const plans = [];
    for (const asset of candidates.values()) {
        if (!asset.file || !inside(gamePath, fs.realpathSync(asset.file))) throw new Error(`Asset is outside the game folder: ${asset.url}`);
        const original = fs.readFileSync(asset.file, 'utf8');
        let change;
        try { change = fixNullAnchorsText(original); }
        catch (error) { throw new Error(`Invalid JSON in ${asset.url}: ${error.message}`); }
        if (change.coordinates) plans.push({ ...asset, original, ...change });
    }
    const result = { root, scanned: candidates.size, changed: 0, components: 0, coordinates: 0, errors: [], backup: null, reopenScene: false };
    if (!plans.length) return result;
    await checkScene();
    result.backup = path.join(project, 'temp', 'slot-utilities', `${Date.now()}-${randomBytes(12).toString('hex')}-anchors.json`);
    fs.mkdirSync(path.dirname(result.backup), { recursive: true });
    fs.writeFileSync(result.backup, JSON.stringify({ version: 1, root, files: plans.map(plan => ({ url: plan.url, uuid: plan.uuid, file: plan.file, content: plan.original })) }, null, 2), { flag: 'wx' });
    for (const plan of plans) {
        let attempted = false;
        try {
            await checkScene();
            if (fs.readFileSync(plan.file, 'utf8') !== plan.original) throw new Error('File changed after scanning. Refresh and retry.');
            attempted = true;
            await request('asset-db', 'save-asset', plan.uuid || plan.url, plan.text);
            if (fs.readFileSync(plan.file, 'utf8') !== plan.text) throw new Error('Saved file did not match the expected result.');
            result.changed++;
            result.components += plan.components;
            result.coordinates += plan.coordinates;
            if (plan.url === sceneInfo.url) result.reopenScene = true;
        } catch (error) {
            let restored = '';
            if (attempted) {
                try {
                    const current = fs.readFileSync(plan.file, 'utf8');
                    if (current === plan.text) {
                        await request('asset-db', 'save-asset', plan.uuid || plan.url, plan.original);
                        if (fs.readFileSync(plan.file, 'utf8') !== plan.original) throw new Error('Restore verification failed.');
                        restored = ' Original file restored.';
                    } else if (current !== plan.original) restored = ' File changed during save; left untouched. Use the backup to review.';
                } catch (restoreError) { restored = ` Restore failed: ${restoreError.message}. Use backup ${result.backup}`; }
            }
            result.errors.push(`${plan.url}: ${error.message}${restored} Stopped; earlier successful files remain fixed.`);
            break;
        }
    }
    return result;
}

module.exports = { fixNullAnchorsText, fixGameAnchors };
