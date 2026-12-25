# Mobile releases and forced updates

How the Expo app gets new code, how an old build is made to update, and the checks to run before and after the store launch. Sync compatibility itself is described in `docs/mobile-sync.md`.

## Runtimes and channels

- `runtimeVersion` uses the `appVersion` policy (`apps/mobile/app.config.ts`): the runtime is the app `version`, for example `1.0.0`. An EAS Update only reaches binaries of the same runtime, so once `1.1.0` ships, `1.0.0` binaries keep receiving only updates published for `1.0.0`.
- Build profiles in `apps/mobile/eas.json` publish to the channel of the same name (`development`, `preview`, `production`) and use the EAS environment of that name. Run `eas` from `apps/mobile`; there is no root `eas.json`.
- The `simulator` profile is `preview` as an iOS Simulator build. Run it on [Expo Simulators](https://docs.expo.dev/eas/simulators/introduction/) to test iOS without a Mac: `eas build --platform ios --profile simulator`, then `eas simulator:start --platform ios --build-id <id> --max-duration-minutes 15`. Stop the session when done; it uses the plan's simulator minutes.
- Bump `version` whenever native code changes: a new or upgraded native module, an Expo SDK upgrade, a config plugin, permissions or other native settings in `app.config.ts`. Then build and submit new binaries.

## Publishing an update

```bash
bun run --cwd apps/mobile ota:check --channel production
bun run --cwd apps/mobile ota:publish --channel production --message "Fix vocabulary audio"
```

Add a "Yang baru" entry first (see "What's new" below). Without `--message`, the update is named after that entry.

`scripts/ota-publish.ts` lists every finished build on the channel with the current runtime and compares the fingerprint EAS recorded for it with the project's fingerprint. It publishes (`eas update`) only when all of them match. When a hash differs, it compares the two fingerprints source by source (`scripts/native-fingerprint.ts`) and ignores the peer hash bun appends to store folders (`node_modules/.bun/<name>@<version>+<hash>/`): changing a JavaScript-only dependency such as TypeScript renames those folders and so changes the autolinking paths, although the native code is the same. Module versions, native sources, the Expo config and assets still count. It also ignores the tooling files (Babel, caniuse) that only a fingerprint made on Windows contains, because `@expo/fingerprint` matches its ignore list against paths with backslashes there. A build whose fingerprint lists no native modules at all (the tool swallows that failure; Android build 3 of 1.0.2 is one) is compared through its commit instead: every native module of the project must be in that commit's `bun.lock` in the same version. This cannot see changes that were uncommitted when the build was made, so build releases from a clean tree. The script refuses to run when the project's own modules cannot be listed. A remaining mismatch means some installed binary has different native code, and the update could crash it on launch. The fix is a `version` bump and new builds, not a forced publish. `--platform ios|android` limits the check and the update to one platform; it is required while only one platform has builds on the channel.

The script then bundles the update itself with the `env` block of the channel's build profile in `eas.json`, the variables the channel's builds were made with, and uploads it with `eas update --skip-bundler`. `eas update` on its own applies only the EAS environment's variables, so Expo would inline `apps/mobile/.env`, which points at the tailnet dev server; on 2026-11-13 a production update shipped that way and iPhones that applied it could not reach the server. The export passes `--clear`, because Metro's cache keeps `EXPO_PUBLIC_*` values inlined by an earlier bundle. Before uploading, the script fails unless every bundle contains the profile's `EXPO_PUBLIC_API_URL` and no `*.ts.net` host.

`apps/mobile/fingerprint.config.js` leaves `package.json` scripts and `eas.json` out of the fingerprint, so editing dev scripts or submit settings does not block updates. If you add a native build hook (`eas-build-*` or `postinstall` scripts), bump `version` yourself.

## How an update reaches the learner

`app.config.ts` keeps the expo-updates defaults: `checkAutomatically: ON_LOAD` checks on every cold start, and `fallbackToCacheTimeout: 0` starts the app at once on the cached bundle while the new one downloads for the next launch. Never make the launch wait for a download; the app is offline-first and learners are often on slow networks.

Cold starts can be days apart while the OS keeps the app suspended, so `OtaUpdateWatcher` (`apps/mobile/src/lib/ota-updates.ts`, mounted in `app/_layout.tsx`) also:

1. checks and downloads every time the app returns to the foreground. A check without a new update fetches only the manifest;
2. shows the download through the sync activity surfaces: `selectSyncActivity` reports it as `updating` ("Mengunduh pembaruan aplikasi", with a percentage when the server sends sizes), ahead of download summaries and queued progress;
3. on Android, applies the update by itself (`Updates.reloadAsync()`) only on a fresh start, so it never cuts into a study session: when the learner returns after at least 10 minutes in the background and it is already downloaded, or when its download finishes within 20 seconds of a launch or such a return. Either way the learner must be on a tab root (no lesson, attempt, game or sheet open) and no sync may be running. It never reloads while backgrounded, which Expo marks experimental;
4. otherwise, on Android, reports it as `update` once sync has nothing else to say, so the snackbar ("Mulai ulang") restarts the app, and the sync status sheet lists the app version with a restart button.

On iOS a downloaded update applies only on the next cold start, and the app never reloads while it runs (`OTA_NEEDS_COLD_START`). React Native before 0.88.2 can use freed memory when the old instance is torn down during a render ([react/react-native#60324](https://github.com/react/react-native/issues/60324)); a TestFlight tester hit it on 1.0.2 build 10, and on a cloud simulator 3 of 10 fresh installs of 1.0.2 crashed right after downloading an update, before signing in. The other 7 reloaded and survived, so one good run proves nothing: check the log for `restartCount: 1` instead. The sync status sheet, Pengaturan → Periksa pembaruan and the forced update gate tell the learner to close and reopen the app instead. Remove this once the app is on React Native 0.88.2 or later. Builds made before this change still reload and can crash when a newer update is published for them.

The outbox is in SQLite, so a reload loses no progress. Pengaturan → Periksa pembaruan stays as the manual path.

## Forcing an update

Every mobile request sends `x-hakgyo-client: protocol=…;runtime=…;update=…;platform=…`. Sync procedures reject clients older than `MIN_SYNC_PROTOCOL` (`@hakgyo/shared/mobile-sync`) with `UPGRADE_REQUIRED`, and the app shows `ForcedUpdateGate`:

1. It checks for an EAS Update on the binary's channel and runtime, downloads it and reloads (on iOS it asks the learner to close and reopen the app).
2. When none exists (the fix needs a new binary), it links to the store listing in `STORE_URLS` (`apps/mobile/src/components/forced-update-gate.tsx`) and lists the "Yang baru" entries of newer versions, which it loads from `mobileRelease.storeNotes` because the old binary cannot contain them.

The outbox stays on the device and syncs after the update.

Order of a breaking change (the full playbook for large backend changes is `docs/backend-changes.md`):

1. Deploy a server that accepts the old and the new client.
2. Ship the new client (an update, or a store build when native code changed).
3. Check adoption (below) until the old builds are rare.
4. Raise `MIN_SYNC_PROTOCOL`.

Never raise the minimum in the same deploy that changes the contract.

Rules that keep old clients and queued work safe:

- Operations in the outbox were written by older JavaScript and replay after an update. Prefer adding optional fields or a new kind. An incompatible change to an existing operation `kind` needs an `OPERATION_VERSION` bump, an upcaster from the previous version and a new frozen fixture file, and the server keeps accepting the old versions; follow "Changing an operation" in `docs/mobile-sync.md`.
- Cached data (course bundles, the learner index) is disposable: bump `BUNDLE_SCHEMA` or `INDEX_SCHEMA` instead of migrating it on the device.
- Temporary server unavailability (maintenance, overload) must use a transient error code such as `SERVICE_UNAVAILABLE`. `BAD_REQUEST`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT` and `PRECONDITION_FAILED` are terminal for the sync engine and eventually move operations to the dead-letter list.

## What's new

Release notes live in `packages/shared/src/release-notes.ts` (`@hakgyo/shared/release-notes`), newest first. Each entry has an `id` (the release date, plus `.2`, `.3` for later releases that day), the app `version` that first ships it, a title and short Indonesian bullet points written for learners.

- Every bundle ships the entries up to its own `version`. After an update brings an entry the learner has not seen, the app shows it once in the "Yang baru" sheet (`WhatsNewPrompt`), and Pengaturan → Yang baru (`app/profile/whats-new.tsx`) lists them all. The newest id shown is remembered in SecureStore; a fresh install remembers the newest entry without showing it.
- The forced update gate uses the same `ReleaseNotesPanel`. On the store path it shows the entries whose `version` is newer than the binary.
- Add the entry in the PR that makes the change. For a store release, add the first entry of the new `version`; the web deploy then shows it to outdated binaries in the gate. An update without a new entry (a silent fix) shows no prompt.

## Maintenance mode

For big backend changes and incidents, switch the server to maintenance (`MAINTENANCE_MODE`: `scheduled`, `read_only` or `full`) instead of forcing an update. The app keeps working like offline: learners study from the device, the outbox queues and syncs when maintenance ends. Modes, toggling on Vercel, what each mode blocks and the runbook are in `docs/maintenance.md`.

## Who runs which build

`mobileSyncV2.getManifest` stores the newest build per user and platform in `mobileClientVersion` (written after the response, at most hourly per user). Builds older than the `platform` header field are not recorded.

```sql
SELECT platform, runtime, protocol, "updateId", count(*) AS users
FROM "mobileClientVersion"
WHERE "lastSeenAt" > now() - interval '30 days'
GROUP BY 1, 2, 3, 4
ORDER BY users DESC;
```

## Before the store launch

Test the update path on real `preview` or `production` builds; dev clients skip it. The `development` channel builds are dev clients and cannot run it.

1. Publish an update with `ota:publish` and confirm the build applies it (Profil shows the update id). A build that already has `OtaUpdateWatcher` downloads it when brought back to the foreground, shows "Mengunduh pembaruan aplikasi" and then, on Android, "Pembaruan aplikasi siap", and applies it by itself after 10 minutes in the background. An iPhone applies it on the next cold start. Older builds still need two cold starts.
2. Trigger the gate with an update available: build a client with a higher `SYNC_PROTOCOL`, raise `MIN_SYNC_PROTOCOL` on the server it talks to, and publish that client as an update. An older build must show the gate, download the update and come back working.
3. Trigger the gate with no update available (raise the minimum without publishing): the gate must show the store button and open the listing.
4. Undo both server and channel changes afterwards.

Raising the minimum on production is only acceptable while nobody outside the team uses the app. Afterwards, use a build that points at a Vercel preview deployment.
