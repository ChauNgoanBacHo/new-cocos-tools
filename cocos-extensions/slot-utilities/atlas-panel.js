'use strict';

module.exports = Editor.Panel.define(require('./folder-panel')({
    title: 'Create AutoAtlas',
    description: 'Direct child folders only. Cocos default settings. Existing AutoAtlas assets are preserved.',
    actionLabel: 'Create AutoAtlas',
    message: 'create-auto-atlases',
    busyMessage: 'Creating AutoAtlas assets...',
    confirmMessage: folder => `Create auto-atlas.pac in each direct child folder of ${folder}? Existing AutoAtlas assets will be skipped.`,
}));
