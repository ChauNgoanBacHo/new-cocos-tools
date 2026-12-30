# Slot Utilities

Standalone Cocos Creator **3.7.3** editor extension. No npm install or compilation needed. Not a browser extension and not a game runtime script.

## Install

1. Copy the entire `slot-utilities` folder into `<Cocos project>/extensions/`.
2. Open Creator's Extension Manager and enable the extension, or restart Creator.
3. Use **Extensions > Slot Utilities** for direct commands.

## Fix Null Anchors

Save and open the target game scene, then choose **Extensions > Slot Utilities > Fix Null Anchors**. The command scans saved `.scene` / `.prefab` assets recursively in that scene's containing game folder. It replaces only literal `null` in `_anchorPoint.x` / `.y` of `cc.UITransform` objects with `0`; existing numeric values, unrelated nulls, UUIDs and file formatting are preserved.

Unsaved scenes and Prefab Mode are rejected. Changes are written through Asset Database with a backup at `<project>/temp/slot-utilities/<timestamp>-<id>-anchors.json`. A failed or stale write stops the batch; previously fixed files remain fixed. Console reports files, components, coordinate counts, errors and the backup path. Reopen the current scene after a fix before editing/saving it, so the editor does not overwrite the repaired serialized file with old in-memory data.

## Direct Menu Commands

- **Fix Null Anchors**: repair null UITransform anchors in the current game source (see above).
- **Disconnect All Prefab**: disconnect in the active scene immediately, without opening a panel. Review Console output and save manually afterward.
- **Start TS + ESLint**: use the `scripts` folder beside the saved active `.scene`, or the scene's containing folder if no `scripts` folder exists. Start both checkers in watch mode; report file/line diagnostics in Console.
- **Stop TS + ESLint**: terminate the worker and its watcher, without opening a panel.
- **Convert Sprite**: opens the image conversion panel with Creator's `ui-select` and `ui-input` folder search. Only subfolders inside the saved active scene's containing game folder are queried, not the entire project. Relative folder names, game source path, match count, and the full selected path are displayed. No OS file dialog or pasted paths.
- **Create AutoAtlas**: uses the same folder selector and creates one AutoAtlas per direct child folder, with Creator defaults.

Switching scenes does not automatically move/restart a watcher. Click Start again to explicitly check the new scene's folder. Unsaved scenes and Prefab Mode are rejected. Project-wide assets-root scans remain blocked.

Works on macOS and Windows. Cocos 2.x is not supported.

## Disconnect All Async Prefab

- Open the target scene in Creator, not Prefab Mode.
- Click **Disconnect All Prefab** directly in the menu.
- This unlinks **all linked prefab instances**, including non-async and nested instances. It does not change source `.prefab` assets.
- Uses the editor's `scene:unlink-prefab` operation with separate UUID and `removeNested` arguments, rather than modifying serialized scene JSON or deleting `_prefab` manually.
- Review the reported disconnected/remaining counts and any errors. Save the scene manually in Creator after checking the hierarchy and references.
- No automatic save. Use version control or a scene backup before bulk operations. The first failed/unverified unlink stops the batch; earlier successful unlinks remain in the unsaved scene.

## Convert Sprite

1. Open the target saved game scene, then **Convert Sprite**. Search and choose an image subfolder from the dropdown. Non-folder assets and selections outside the displayed game source are rejected. Close/reopen the panel after switching games to reload the folder list.
2. Click **Convert Sprite** and confirm. Subfolders are included.
3. Update `type: sprite-frame`, set `redirect` to the existing SpriteFrame UUID (or the Creator 3.7.3 `@f9941` subasset ID for a new frame), and set `fixAlphaTransparencyArtifacts: false`.
4. Existing UUIDs and other meta settings are preserved. The Asset Database reimports images to generate SpriteFrame subassets. Verification requires a real SpriteFrame submeta, matching redirect, and alpha fix off; the original import-default `type` alone is not proof of the effective type.

Only image importer assets inside the specified folder are processed. Selecting the entire `assets` root is blocked. Avoid folders containing Spine pages, normal maps or other textures that should remain textures.

Original metas are backed up before changes in `<project>/temp/slot-utilities/<timestamp>-<id>-metas.json`. An individual failed conversion attempts to restore its original meta; failures include the actual redirect, frame UUID and alpha flag, with the backup path also reported. Successful conversions are not rolled back if another image fails. Results include total images, converted, unchanged and errors counts.

## Create AutoAtlas

Open **Create AutoAtlas**, select a parent such as `data/9670_UI_EN`, and confirm. The extension queries directories through Asset Database and creates `auto-atlas.pac` in each direct child folder only. It does not create an atlas in the selected parent or in grandchildren.

The `.pac` payload contains only `{ "__type__": "cc.SpriteAtlas" }`. Creator generates the UUID, meta and default import settings; no atlas width, padding, compression or filtering settings are overridden. Existing direct-child AutoAtlas assets (even with other filenames) and target filename collisions are skipped, never overwritten. Results list created/skipped assets and individual errors. This creates configuration assets only; it does not build/pack the game.

## TypeScript / ESLint

- Disable/remove the old `typescript-checker` extension first. Its `load()` auto-starts its own watcher; Slot Utilities cannot control a separate extension's process.
- Use **Start TS + ESLint** directly in the menu. It checks immediately and rechecks saved `.ts`, `.tsx`, `.js`, or `.jsx` changes in the detected source folder. No folder selection is needed. Scene, prefab and meta saves do not trigger a check.
- **Stop TS + ESLint** or unloading the extension terminates the checker process. Opening/reloading the extension does not auto-start checks. Late results from stopped runs are discarded. Closing the unrelated image-conversion panel does not stop a menu-started watcher.
- Requires installed Node.js (Node 22 recommended) available in Creator's PATH; `/opt/homebrew/bin/node` and `/usr/local/bin/node` are also detected on macOS. Uses `typescript` and `eslint` installed in the Cocos project, not the Electron app's dependencies. No packages are downloaded automatically.
- TypeScript extends the project's `tsconfig.json`, preserves explicit `files` and Cocos declarations in `temp/declarations`, uses `noEmit`, disables unused checks like the previous checker, and limits file diagnostics to the selected source folder. Imported source dependencies are still analyzed for type information.
- ESLint uses the project's existing config/rules with autofix disabled. Missing dependencies/config errors appear separately; they are not reported as a clean pass. Only use project ESLint configs you trust, as configs execute Node code.
- Console results show checker, rule, file, line, column and message (first 200 issues, full counts). Fix the reported issues and recheck to inspect the rest.
- Watch monitors source-folder saves, not changes to external declarations or lint configs. Use Stop and Start after changing those.

Run checker regression tests from the DevKit repository:

```bash
node --test scripts/slot-utilities-checker.test.mjs
```

## Verification

Implementation checked against the locally installed Creator 3.7.3 message declarations, package contribution format, and project image meta fields. Mock tests cover nested unlink calls, folder boundaries, meta preservation, backups, idempotence and failed-import restoration:

```bash
node --test scripts/cocos-scene-tools.test.mjs
```

Live acceptance test in Creator is still required: run on a copied scene and a small copied image folder, inspect refs and SpriteFrame subassets, save and reopen the scene. Do not deploy to other Creator versions without checking their editor APIs.
