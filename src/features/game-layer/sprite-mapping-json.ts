export interface SpriteMapping {
    path: string;
    value: string;
}

export function normalizeSpriteMapping(row: SpriteMapping): SpriteMapping {
    return {
        path: row.path.trim().replace(/^Canvas\/Director\//, ''),
        value: row.value.split(',').map(value => value.trim().replace(/^\d{4}_/, '')).join(','),
    };
}

export function parseSpriteMappingJson(text: string): SpriteMapping[] {
    const data: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Expected an object with version: 1 and mappings: [{ path, value }].');
    const document = data as Record<string, unknown>;
    if (document.version !== 1) throw new Error('Unsupported mapping version. Use version: 1.');
    if (!Array.isArray(document.mappings) || !document.mappings.length || document.mappings.length > 5000) throw new Error('mappings must contain 1 to 5000 rows.');
    const paths = new Set<string>();
    return document.mappings.map((entry: unknown, index: number) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`Row ${index + 1}: expected { path, value }.`);
        const row = entry as Record<string, unknown>;
        if (typeof row.path !== 'string' || typeof row.value !== 'string') throw new Error(`Row ${index + 1}: path and value must be strings.`);
        const normalized = normalizeSpriteMapping({ path: row.path, value: row.value });
        if (!normalized.path || /[\r\n=]/.test(normalized.path) || /[\r\n]/.test(normalized.value) || normalized.value.split(',').some(value => !value)) throw new Error(`Row ${index + 1}: path and asset names must not be empty or contain line breaks; path must not contain =.`);
        if (paths.has(normalized.path)) throw new Error(`Row ${index + 1}: duplicate node path ${normalized.path}.`);
        paths.add(normalized.path);
        return normalized;
    });
}

export function exportSpriteMappingJson(rows: SpriteMapping[]): string {
    const document = { version: 1, mappings: rows.map(normalizeSpriteMapping) };
    parseSpriteMappingJson(JSON.stringify(document));
    return JSON.stringify(document, null, 2) + '\n';
}
