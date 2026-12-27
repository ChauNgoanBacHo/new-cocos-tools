# Super App

## Install

```bash
npm install
```

## Dev

```bash
npm run dev
```

## Build

```bash
npm run build
```

## Build Electron

```bash
npm run build:electron:mac
npm run build:electron:linux
```

## Build macOS update artifacts

```bash
npm run release:mac
```

This creates the macOS ZIP and signed `update-mac-<arch>.json` in `release/`, along with any builder metadata.

## Publish a macOS auto-update

Use **Actions -> Release macOS**. The workflow builds macOS Apple Silicon (`arm64`) only, signs the update with the existing Ed25519 key, and publishes with GitHub's temporary `GITHUB_TOKEN`. No personal access token is required.

One-time setup: add a repository Actions secret named `UPDATE_SIGNING_PRIVATE_KEY`, containing the full existing PEM private key from `~/.config/one-punch-devkit/update-private.pem`. Do not generate a new key: installed clients already trust `assets/update-public.pem`.

With an authenticated GitHub CLI, upload it without printing the key:

```bash
gh secret set UPDATE_SIGNING_PRIVATE_KEY \
  --repo ChauNgoanBacHo/new-cocos-tools \
  < "$HOME/.config/one-punch-devkit/update-private.pem"
```

Alternatively, use the repository **Settings -> Secrets and variables -> Actions -> New repository secret**. Do not paste the private key into issues, source files, or chat.

For each release:

1. Update `package.json` and `package-lock.json` only when ready to release, then commit/push to `main`.
2. Open **Actions -> Release macOS -> Run workflow**, selecting `main`.
3. Wait for the workflow to publish the ZIP and signed manifest in GitHub Releases. Pushing commits or tags does not start a release automatically.

The workflow rejects mismatched tags, commits outside `main`, wrong signing keys, and already-published versions. If publishing failed after creating a draft, rerun the same workflow to finish that draft. It never builds Windows/Linux or Spine Notes. The private key is written only to the runner's temporary folder and removed in an always-run cleanup step.

Local `npm run release:mac` still works with the local signing key. Local publishing remains optional and needs `GH_TOKEN` or `GITHUB_TOKEN`; it is not required when using Actions.

The packaged app checks GitHub Releases automatically and downloads newer versions in the background. Install the transition version `0.5.11` manually once to enable the internal updater below.

### Internal macOS updater (0.5.11+)

macOS builds now use an internal installer helper instead of Squirrel.Mac. An Apple Developer certificate is not required for this update mechanism. It does not disable Gatekeeper, remove quarantine attributes, or request administrator rights. Install the app in a writable location such as `~/Applications` if `/Applications` is not writable by your user.

- Install `0.5.11` manually once. Older clients still use Squirrel and cannot install this transition automatically.
- Release machine: run `npm run update:keygen` only once if no key exists. The public key is committed in `assets/update-public.pem`; the private key is stored outside the repository at `~/.config/one-punch-devkit/update-private.pem` with mode 600.
- Back up the private key securely. Other release machines may set `UPDATE_SIGNING_KEY_PATH` to the same key. Never commit it or include it in an app/release. Replacing the key breaks trust for existing clients.
- `npm run release:mac` builds the ZIP and signs an architecture-specific `update-mac-arm64.json` (or x64). Publishing uploads all artifacts into a draft and publishes only after uploads finish. Actions supplies `GITHUB_TOKEN` automatically; end users need no token.
- Clients verify the Ed25519 signature, architecture, version, file size, and SHA-256 before extraction. Installation rechecks the signature/checksum and the extracted bundle ID/version.
- Clicking `Restart & Install` prepares a sibling staging folder and starts a detached helper. The helper waits for app exit, moves the old bundle to a backup, installs the new bundle, then asks macOS to open it. Failed replacement or immediate launch-request failure restores the backup. It does not detect crashes that occur after macOS accepts the launch request.
- Backups stay in `.one-punch-update-*` next to the installed app. Keep them until the new app is confirmed working; they may then be deleted manually. The installer status is recorded in `~/Library/Application Support/one-punch-devkit/update-result.txt`.
- Updates are full ZIP downloads. The workflow avoids manual replacement; it does not promise delta-only downloads.

Test with `npm run test:updater`. The current test pair is the local `0.5.12` build with the Settings marker and release `0.5.13` without that marker. From the local app, check/install the newer release; confirm the app reopens as `0.5.13`, the marker is gone, and existing settings remain. Do not overwrite a published version.

### Verified status

- User confirmed the build succeeds after the workflow setup/fix. Current source version: `0.5.13`.
- Workflow runs manually only; GitHub supplies the publish token. Keep using the same Ed25519 key in `UPDATE_SIGNING_PRIVATE_KEY`.
- The key path is exported from shell `$RUNNER_TEMP` through `$GITHUB_ENV`. Do not put `${{ runner.temp }}` in job-level `env`; GitHub rejected that context there.
- End-to-end installation from `0.5.12` to `0.5.13` has not yet been confirmed by the user. Build success alone is not confirmation that auto-update installation succeeded.

## Starter Kit: Clone Version

The **Big Win** radio group below **Table Format** selects the `WinEffectModule{gameId}` template:

- **Next Level (New)** is the default. Each click advances one win tier; a click at the final tier counts to the final amount. Includes click cooldown, amount pulse, and cleanup of counting tasks.
- **Skip to Final (Old)** keeps the previous template and its final-tier skip behavior.

The selection persists locally and is sent through both preview and creation IPC calls. Switching templates overwrites the script using the selected content while retaining its existing `.meta` UUID. Cocos 2.x generation retains global `sp`, bare `@ccclass`, `cc.Tween`, and `null!` conventions. Its amount pulse uses `getScale` and individual scale axes because the [Cocos 2.4 Node API](https://docs.cocos.com/creator/2.4/api/en/classes/Node.html) exposes `scale` as a number rather than a Vec3.

Running Starter Kit checks `version.json` next to the selected `.scene` or `.fire` file. The cloned base version `0.0.5` is reset to `0.0.1`, preserving other JSON fields and the existing meta file. Missing files and other versions are not changed. The updated version file appears in the result list; preview does not write it. Invalid JSON is reported before scripts are generated.

Verify with `node --test scripts/scene-kit-version.test.mjs`.

### Near-Win Template (Cocos 3.x)

Starter Kit creates `Table/SlotTableNearWinModule{gameId}.ts` and replaces base UUID `90406fdb-a928-4f78-9675-8dc1a44fec3f` in the selected scene and game-local Main/Free prefabs. The common module meta UUID is preferred when available. Existing component properties and generated script meta UUIDs are retained. Disconnect shared async prefabs in Cocos and save the scene before running Starter Kit.

The template cross-fades the previous/current Spine effect with matching track time, dims landed non-scatter symbols, restores them on completion, and cancels pending slowdown/effects on fast stop. Add a second Spine effect node and assign `previousNearWinEffect` in Cocos; use the same skeleton/animation as `nearWinEffect`. It always resolves the main effect as Spine and inherits the base looping animation behavior (`animationName` defaults to `animation`). The old 9831 Animation-clip handling is excluded.

Optionally assign the `highlightNearwin` Node on `SlotTableModule`. A valid holder temporarily parents the active near-win reel, matching the table's world position/rotation/scale to preserve its running position tween. Missing/invalid refs and parent cycles are skipped. The original parent and sibling index are restored when changing reels, stopping, fast-stopping, syncing/resetting or unregistering events. No background dimming is attached to this feature.

`SlotReelModule` supplies delayed near-win slowdown and non-blurred symbols. `SlotTableModule` emits `TABLE_EVENT_{gameId}.STOP_NEAR_WIN` on immediate stop. The generated table config exposes the four `GameConstant` near-win values: start delay `0.57`, step `25`, speed multiplier `1.05`, half-step multiplier `1.025`. Existing table-config values are preserved when adding missing fields. Starter Kit also binds the generated table config and table module in the scene/Main/Free prefabs so these settings and events are used. Background dimming, monster logic, random-symbol weighting/cadence and custom scatter handlers from 9831 are excluded. Cocos 2.x templates are unchanged.

## Add Component: Super Turbo

Open **Game Layer -> Add Component**, select **Super Turbo**, and choose the game's Cocos 3.x scene. Its path determines the game ID and project root.

The three fields are **TurboButton UUID**, **TurboButtonSwitcher UUID**, and **GameInit UUID**, not file paths. All are empty by default; enter the source component UUIDs for the game. Previously auto-filled default values are cleared once, while saved custom values are preserved. Click **Add Super Turbo** to find those component types in the selected scene and prefabs inside the game folder. Only matching script `__type__` UUIDs are replaced; existing Node/property refs are preserved. Other scene files and symlinked prefabs are not scanned.

The feature creates these game-scoped scripts and their `.meta` files without rerunning Starter Kit:

- `scripts/Gui/TurboButton{gameId}.ts`
- `scripts/Gui/TurboButtonSwitcher{gameId}.ts`
- `scripts/Core/SuperTurboContext{gameId}.ts`
- `scripts/Core/GameInit{gameId}.ts`

All targets must belong to the selected game folder. The source UUID inputs must be full UUIDs; serialized raw and compressed component UUIDs are supported. Existing script contents are fully overwritten with the current feature templates and reported as Updated when changed; customized code in these feature scripts is replaced too. Existing meta files and UUIDs are preserved. Validation failures write nothing; file-write failures attempt to restore all changed files, including overwritten scripts. Identical scripts remain Unchanged on subsequent runs.

Close/save the target scene/prefab in Creator before applying changes. The new `superTurboButton` Node property must be assigned separately in Creator. If `SOUND_CONFIG.BTN_SUPERTURBO_ON` is missing, the result reports it without editing SoundConfig. These four templates do not add further reel-speed integrations beyond the supplied Super Turbo code.

Run feature tests with `npm run test:add-component`.

## Preview

```bash
npm run preview
```
