'use strict';

exports.methods = {
    prefabRoots() {
        const scene = require('cc').director.getScene();
        if (!scene) throw new Error('Open a scene first.');
        const roots = [];
        function visit(node) {
            if (node._prefab && node._prefab.root === node && node._prefab.asset) {
                roots.push({ uuid: node.uuid, name: node.name });
            }
            for (const child of node.children) visit(child);
        }
        visit(scene);
        return { scene: scene.uuid, roots };
    },
};
exports.load = function () {};
exports.unload = function () {};
