# Replace Sprite JSON

Use `replace-sprite-mappings.example.json` as a sample for AI-generated mappings.

- Root object: `version: 1`, `mappings` array (1 to 5000 rows).
- Each row requires string `path` and string `value`. Do not include row IDs.
- `path` is relative to `Canvas/Director/`. Full paths with that prefix are also accepted and normalized.
- `value` is an asset name without the game ID prefix. A single image uses one name; button states use comma-separated names in Normal, Pressed, Hover, Disable order, without spaces after commas.
- The current UI Game ID is used when replacing. Scene paths and game IDs are not imported or exported.
- Import validates the entire file before asking to replace the current list. Invalid imports leave mappings unchanged.
- Import does not modify the scene. Click Replace Sprite separately.
- Imported lists are persisted as-is, without automatically appending default mappings. Reset Default restores the built-in list.

Suggested AI prompt:

```text
Create a Replace Sprite JSON document with version 1 and a mappings array.
Each entry has path and value strings. Paths are relative to Canvas/Director/.
Asset names omit the game ID prefix. For buttons, value is a comma-separated
string in Normal,Pressed,Hover,Disable order, with no spaces after commas.
Do not invent node paths or asset names; use the list I provide.
Return only valid JSON, following replace-sprite-mappings.example.json.
```
