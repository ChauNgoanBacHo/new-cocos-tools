# Replace Sprite JSON

Use `replace-sprite-mappings.example.json` as a sample for AI-generated mappings.

- Export uses `version: 2` and `groups: [{ name, mappings }]`. Each group uses the asset folder name and contains its mappings. Version 1 flat files remain importable; they appear under `Ungrouped` without guessing a folder from node paths.
- Total: 1 to 5000 mappings. Group names must be unique and nonempty. Version 2 allows several different asset cases for the same node path; identical path/value pairs are rejected. Version 1 keeps its original unique-path validation.
- Each row requires string `path` and string `value`. Do not include row IDs.
- `path` is relative to `Canvas/Director/`. Full paths with that prefix are also accepted and normalized.
- `value` is an asset name without the game ID prefix. A single image uses one name; buttons require four comma-separated names in Normal, Pressed, Hover, Disable order, without spaces after commas. The editor displays four separate fields. Incomplete button states block export and replacement.
- The current UI Game ID is used when replacing. Scene paths and game IDs are not imported or exported.
- Import validates the entire file before asking to replace the current list. Invalid imports leave mappings unchanged.
- Import does not modify the scene. Click Replace Sprite separately.
- Imported lists are persisted as-is, without automatically appending default mappings. Reset Default restores the built-in list.

Suggested AI prompt:

```text
Create a Replace Sprite JSON document with version 2 and a groups array.
Each group has a name (actual asset folder, without game ID prefix) and mappings array.
Each entry has path and value strings. Paths are relative to Canvas/Director/.
Asset names omit the game ID prefix. For buttons, value is a comma-separated
string in Normal,Pressed,Hover,Disable order, with no spaces after commas.
Do not invent node paths or asset names; use the list I provide.
Return only valid JSON, following replace-sprite-mappings.example.json.
```

```json
{
  "version": 2,
  "groups": [
    { "name": "BigSprite", "mappings": [{ "path": "GameMode/BG_MainG", "value": "BG_MainG" }] },
    { "name": "MainUI", "mappings": [{ "path": "UIManager/MenuButton", "value": "Btn_Menu_Normal,Btn_Menu_Pressed,Btn_Menu_Hover,Btn_Menu_Disable" }] }
  ]
}
```

JSON groups are retained metadata, not asset lookup scope. The editor displays a scene-node tree derived from paths: `GameMode`, `UIManager`, `PopupControl`, and their descendants. There is no Ungrouped section or asset-group selector in the UI. Legacy flat mappings automatically appear in the correct scene branches without changing their data or storage key. JSON import/export still preserves existing folder-group metadata for compatibility. Folder-qualified duplicate asset selection is not implemented.

Each element uses a Sprite/Button radio choice. Sprite has one asset field; Button has four state fields. All branches start expanded and can be collapsed individually. New elements are added through JSON import only; there are no manual Add Element buttons. The node field displays the leaf name; renaming keeps the parent, while pasting a path containing `/` moves the mapping to that path. Full paths are available on hover.

## Asset-to-Node Rules

The built-in default prioritizes landscape cases from `replace-sprite-9691.json`, then the original general mappings. Additional portrait-only cases from `replace-sprite-9686.json` are stored separately by row scope (`portrait: true`) and activated by the Portrait toggle beside the Mapping List heading, off by default. Hidden portrait cases are excluded from the tree, count, export, validation, and replacement, but are retained for later use. Common mappings remain available in landscape. Only identical path/value pairs are removed. Missing nodes or assets are reported and skipped; subsequent cases still run. Once a node has been replaced successfully, later cases cannot overwrite it. Paths containing `/` must match the specified hierarchy and do not fall back to unrelated nodes sharing the same leaf name.

The toggle preference persists locally. Existing portrait preset rows are classified without deleting customized data; edits keep their scope. Importing a JSON containing portrait cases enables the toggle so imported rows are visible. Version 1 and 2 rows may optionally carry a boolean `portrait` field; exports preserve it.

Unchanged original defaults and the previous combined portrait default are migrated automatically using the existing storage key. Customized or imported lists are preserved; Reset Default loads the combined landscape-first list. Export puts all fallback cases for a node in its first case's metadata group to preserve their execution order across roundtrips.

These are review rules for preparing import files, not automatic fuzzy matching in the replacement engine. Keep explicit node-to-asset pairs; do not silently rewrite existing user mappings or global defaults for one game's naming scheme.

1. Read the actual target scene first. Select the gameplay scene containing `Canvas/Director`, not a loading or holder scene. Use exact hierarchy paths, including portrait variants such as `PortraitBet`, `MenuPanel`, and `BetHistoryPortrait`.
2. Inspect only the supplied asset folder when preparing candidates. Ignore `.meta`, `.pac`, and directories as image candidates. Verify each image's `.meta` contains a `sprite-frame` sub-asset.
3. Remove only the leading game ID from exported names. Preserve spelling, case, underscores, and internal spaces. Runtime lookup is case-insensitive, but JSON should retain the actual asset spelling.
4. Match semantic roles, not leaf names alone. For example, `MenuButton` can use `Btn_Menu_*`, `PortraitBet/BetIncrease` can use `Btn_Plus_*`, and the menu's lobby button can use `Btn_Home_*`. These associations require checking the full node path.
5. Export buttons only with all four confirmed states in Normal,Pressed,Hover,Disable order. Never invent a missing file. A typo such as `Disbale` must be explicitly reviewed before mapping it to the Disable slot; do not rename source assets automatically.
6. Preserve arrow transforms. Previous/back paging buttons can share `Btn_Next_*` with next buttons if the existing scene rotates or mirrors them. A detail back action can instead use the distinct `Btn_BackDetail_*` family. Do not change rotation or scale as part of mapping.
7. Do not split, merge, or create nodes to fit assets. A multi-part panel or background needs a layout review. A single image with the same general purpose is not automatically an interchangeable replacement.
8. Reject ambiguous duplicate basenames. Static and blurred symbols often share names; selecting whichever file was scanned last is not a valid mapping rule. Leave these out until folder-qualified selection is supported.
9. Do not replace text rendered by Label/Spine, TurboButtonSprite states, or arbitrary script properties as if they were ordinary Sprite/Button references. Use the existing specialized behavior only where applicable.
10. Validate JSON through the existing importer, then verify every node path, compatible component, asset name, and SpriteFrame before replacement. Missing or ambiguous entries belong in a review report, not fabricated mappings.

## Game 9691 Landscape Audit

`replace-sprite-9691.json` is the primary default reference: 61 mappings in 7 asset-folder groups for `cc-ghost-9691/g9691L.scene`. Asset names omit the game ID and can be reused with the active game's ID. Both left and right halves of SettingPanel and TutorialPopup use `Panel_S`.

- The UI folder contains 161 images; all 161 have SpriteFrame sub-assets.
- Uses `BG_MainG`, `BoardG`, landscape `Bet`, direct lobby/settings buttons, and non-portrait `BetHistory` paths.
- Explicit naming differences: `SettingButton -> Btn_Menu_*`, `InfoButton -> Btn_Info_*`, `InfoPanel/TrialButton -> Btn_FreePlay_*`, `Title_Setting -> Title_Settings`, and `Title_BetDetail -> Title_BetDetail`.
- Includes ExtraBet plus/minus buttons using the existing Plus/Minus state families.
- `Frame_Jackpot`, `Frame_BetSize`, and `Frame_Balance` are not in this UI folder. Those general fallback cases remain in the combined default but are not fabricated in this JSON. `Icon_Wallet` is not substituted for `Frame_Wallet`.
- Info page artwork is not assigned automatically: there are six Info images but only three current page nodes. Free-background and decorative artwork also require explicit target nodes.
- Thirteen static/blur symbol basenames are duplicated and excluded from automatic mapping.
- Both serialized nodes at `PopupControl/BetHistory/Container/PanelS_Half` match the same case; this is not a duplicate JSON row. The original 59-case audit matched 60 nodes. The two right-half mappings above were subsequently added at the user's request.
- Verified the actual replacement engine against the scene with writes intercepted: zero failed mappings. The original scene and asset files were not modified. Visual layout remains subject to review in Cocos.

## Game 9686 Audit

`replace-sprite-9686.json` is a 24-row import candidate for `cc-cat-9686/g9686P.scene`. It does not modify the source scene or assets. The inspected UI folder contains 126 images; all 126 have SpriteFrame sub-assets.

- The other scenes are loading/holder scenes (`g9686.scene`, `g9686H.scene`), not targets for this JSON.
- First three entries are semantic layout candidates: `BG_MainG -> BG_Top_MainG` (720x770), `BoardG -> BoardG_Full` (360x510), and `BG_BottomUI -> BG_Bottom`. Review framing/anchors before applying: Replace Sprite updates UITransform dimensions to the SpriteFrame size.
- Existing node paths for portrait bet controls, menu lobby button, and portrait history are used instead of the default landscape paths.
- Panel Info has separate top/bottom pieces; `Panel_Info` itself is only 720x120. It is deliberately not assigned to the full InfoPanel background.
- `Frame_BalanceWinBet` is a combined 720x88 frame. It is not assigned independently to wallet, win, and bet nodes.
- `BG_Top_FreeG_` has a trailing underscore and no confirmed dedicated free-background target in this scene. It is left out.
- Missing families include `Text_Spin`, `Btn_TurboOff_*`, `Btn_TurboOn_*`, `Btn_RealPlay_*`, and the old generic `Panel_L/Panel_S` names. They are not invented or substituted blindly.
- `Btn_Menu2_hover` uses lowercase `hover`; `Btn_ClearHistory_Disbale` has a typo. Neither family has a confirmed matching target in this import.
- Ten symbol basenames occur twice (static and blur folders); they are excluded.
- Arrow orientation, background framing, and the visual appearance still require review in Cocos. This audit verifies serialized paths and asset availability, not gameplay or final art direction.
