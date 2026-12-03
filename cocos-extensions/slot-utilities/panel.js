'use strict';

module.exports = Editor.Panel.define(require('./folder-panel')({
    title: 'Convert Sprite',
    description: 'Includes subfolders. Image Type: SpriteFrame. Fix Alpha Transparency: off.',
    actionLabel: 'Convert Sprite',
    message: 'convert-images',
    busyMessage: 'Converting...',
    confirmMessage: folder => `Convert images recursively in ${folder}? This changes image import settings, including Spine textures if present.`,
}));
