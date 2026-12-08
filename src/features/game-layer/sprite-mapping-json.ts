export interface SpriteMapping {
    path: string;
    value: string;
    group?: string;
    portrait?: boolean;
}

export function normalizeSpriteMapping(row: SpriteMapping): SpriteMapping {
    return {
        path: row.path.trim().replace(/^Canvas\/Director\//, ''),
        value: row.value.split(',').map(value => value.trim().replace(/^\d{4}_/, '')).join(','),
        ...(row.group?.trim() && row.group.trim() !== 'Ungrouped' ? { group: row.group.trim() } : {}),
        ...(row.portrait !== undefined ? { portrait: row.portrait } : {}),
    };
}

export function parseSpriteMappingJson(text: string): SpriteMapping[] {
    const data: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Expected version: 1 with mappings, or version: 2 with groups.');
    const document = data as Record<string, unknown>;
    if (document.version !== 1 && document.version !== 2) throw new Error('Unsupported mapping version. Use version: 1 or 2.');
    let entries: unknown[];
    if (document.version === 2) {
        if (!Array.isArray(document.groups) || !document.groups.length || document.groups.length > 5000) throw new Error('groups must contain 1 to 5000 groups.');
        const names = new Set<string>();
        entries = document.groups.flatMap((entry: unknown) => {
            if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('Expected group { name, mappings }.');
            const group = entry as Record<string, unknown>;
            if (typeof group.name !== 'string' || !group.name.trim() || /[\r\n]/.test(group.name)) throw new Error('Group name must not be empty or contain line breaks.');
            const name = group.name.trim();
            if (names.has(name)) throw new Error(`Duplicate group: ${name}.`);
            names.add(name);
            if (!Array.isArray(group.mappings) || !group.mappings.length || group.mappings.length > 5000) throw new Error(`Group ${name}: expected 1 to 5000 mappings.`);
            return group.mappings.map((row: unknown) => {
                if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error(`Group ${name}: expected { path, value }.`);
                return { ...row, group: name };
            });
        });
    } else {
        if (!Array.isArray(document.mappings)) throw new Error('Expected mappings array.');
        entries = document.mappings;
    }
    if (!entries.length || entries.length > 5000) throw new Error('mappings must contain 1 to 5000 rows.');
    const paths = new Set<string>();
    const cases = new Set<string>();
    return entries.map((entry: unknown, index: number) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`Row ${index + 1}: expected { path, value }.`);
        const row = entry as Record<string, unknown>;
        if (typeof row.path !== 'string' || typeof row.value !== 'string') throw new Error(`Row ${index + 1}: path and value must be strings.`);
        if (row.portrait !== undefined && typeof row.portrait !== 'boolean') throw new Error(`Row ${index + 1}: portrait must be a boolean.`);
        const normalized = normalizeSpriteMapping({ path: row.path, value: row.value, ...(document.version === 2 ? { group: row.group as string } : {}), ...(row.portrait !== undefined ? { portrait: row.portrait as boolean } : {}) });
        if (!normalized.path || /[\r\n=]/.test(normalized.path) || /[\r\n]/.test(normalized.value) || normalized.value.split(',').some(value => !value)) throw new Error(`Row ${index + 1}: path and asset names must not be empty or contain line breaks; path must not contain =.`);
        const caseKey = JSON.stringify([normalized.path, normalized.value]);
        if (cases.has(caseKey) || (document.version === 1 && paths.has(normalized.path))) throw new Error(`Row ${index + 1}: duplicate mapping for ${normalized.path}.`);
        paths.add(normalized.path);
        cases.add(caseKey);
        if (document.version === 2 && ![1, 4].includes(normalized.value.split(',').length)) throw new Error(`Row ${index + 1}: use one Sprite asset or four button states (Normal,Pressed,Hover,Disable).`);
        return normalized;
    });
}

export function exportSpriteMappingJson(rows: SpriteMapping[]): string {
    const firstGroups = new Map<string, string | undefined>();
    const normalized = rows.map(normalizeSpriteMapping).map(row => {
        if (!firstGroups.has(row.path)) firstGroups.set(row.path, row.group);
        return { ...row, group: firstGroups.get(row.path) };
    });
    const document = { version: 2, groups: groupSpriteMappings(normalized).map(group => ({ name: group.name, mappings: group.rows.map(({ path, value, portrait }) => ({ path, value, ...(portrait !== undefined ? { portrait } : {}) })) })) };
    parseSpriteMappingJson(JSON.stringify(document));
    return JSON.stringify(document, null, 2) + '\n';
}

export function groupSpriteMappings<T extends SpriteMapping>(rows: T[]): Array<{ name: string; rows: T[] }> {
    const groups = new Map<string, T[]>();
    for (const row of rows) {
        const name = row.group?.trim() || 'Ungrouped';
        if (!groups.has(name)) groups.set(name, []);
        groups.get(name)!.push(row);
    }
    return Array.from(groups, ([name, rows]) => ({ name, rows }));
}
