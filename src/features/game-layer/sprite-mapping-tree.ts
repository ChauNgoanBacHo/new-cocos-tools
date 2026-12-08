import type { SpriteMapping } from './sprite-mapping-json';

export interface SpriteMappingBranch<T extends SpriteMapping> {
    name: string;
    path: string;
    rows: T[];
    children: SpriteMappingBranch<T>[];
    count: number;
}

export function buildSpriteMappingTree<T extends SpriteMapping>(rows: T[]): SpriteMappingBranch<T> {
    const root: SpriteMappingBranch<T> = { name: '', path: '', rows: [], children: [], count: 0 };
    for (const row of rows) {
        const parts = row.path.trim().replace(/^Canvas\/Director\//, '').split('/');
        let branch = root;
        branch.count++;
        for (const name of parts.slice(0, -1).filter(Boolean)) {
            let child = branch.children.find(item => item.name === name);
            if (!child) {
                child = { name, path: branch.path ? `${branch.path}/${name}` : name, rows: [], children: [], count: 0 };
                branch.children.push(child);
            }
            child.count++;
            branch = child;
        }
        branch.rows.push(row);
    }
    return root;
}
