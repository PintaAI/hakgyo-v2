/**
 * Compares two native fingerprints (`eas fingerprint:compare --json`) while
 * ignoring where bun happened to install each package.
 *
 * Bun keeps packages in `node_modules/.bun/<name>@<version>+<hash>/`, and the
 * hash covers the resolved peer dependencies. Changing a JavaScript-only
 * dependency that many packages list as an optional peer (TypeScript, for
 * example) renames the folders of every Expo module. The autolinking config
 * in the fingerprint records those paths, so its hash changes although the
 * native code is the same. Everything else still counts: module versions,
 * native sources, the Expo config, plugins and assets.
 *
 * Two gaps in what `@expo/fingerprint` records are handled here as well:
 * - On Windows it matches its ignore list against paths with backslashes, so
 *   nothing matches and hundreds of tooling files (Babel, caniuse) are recorded
 *   that Linux and macOS leave out. They are dropped before comparing.
 * - When listing the native modules fails, it records none and says nothing.
 *   `recordsNativeModules` detects that, and `nativeModulesMissingAt` compares
 *   the project's modules with the build's commit instead.
 */

export type FingerprintSource = {
  type: "file" | "dir" | "contents";
  filePath?: string;
  id?: string;
  hash?: string | null;
  contents?: string;
  reasons?: string[];
};

export type Fingerprint = {
  hash: string;
  sources: FingerprintSource[];
};

const BUN_STORE_FOLDER =
  /(node_modules\/\.bun\/[^/]+?@[^/+]+)\+[0-9a-f]{16}\//g;

/** Drops the peer-dependency hash bun appends to a store folder name. */
export function stripBunStoreHashes(text: string): string {
  return text.replace(BUN_STORE_FOLDER, "$1/");
}

/** Expo's own ignore pattern `**\/node_modules/**\/node_modules/**`. */
const NESTED_NODE_MODULES = /(^|\/)node_modules\/.+\/node_modules\//;

/**
 * A plugin file only a fingerprint made on Windows contains. A native module
 * that is a plugin too (`expo` itself) is in every fingerprint, so it stays.
 */
function isWindowsOnlySource(source: FingerprintSource): boolean {
  return (
    !isNativeModuleSource(source) &&
    (source.reasons?.includes("expoConfigPlugins") ?? false) &&
    NESTED_NODE_MODULES.test(source.filePath ?? "")
  );
}

function isNativeModuleSource(source: FingerprintSource): boolean {
  return (
    source.reasons?.some((reason) =>
      /^(expo|rncore)Autolinking/.test(reason),
    ) ?? false
  );
}

/** Whether the fingerprint lists the native modules (Expo's and React Native's). */
export function recordsNativeModules(fingerprint: Fingerprint): boolean {
  return ["expoAutolinkingConfig", "rncoreAutolinkingConfig"].every((id) =>
    fingerprint.sources.some((source) => source.id?.startsWith(id)),
  );
}

/** Whether the fingerprint has no trace of native modules, so listing them failed. */
export function lacksNativeModules(fingerprint: Fingerprint): boolean {
  return !fingerprint.sources.some(isNativeModuleSource);
}

/** The fingerprint without its native modules, for comparing the rest. */
export function withoutNativeModules(fingerprint: Fingerprint): Fingerprint {
  return {
    ...fingerprint,
    sources: fingerprint.sources.filter(
      (source) => !isNativeModuleSource(source),
    ),
  };
}

/** What the build's commit says about its packages. */
export type CommitPackages = {
  /** `bun.lock` at the commit. */
  lock: string;
  /** `dependencies` of apps/mobile at the commit. */
  dependencies: Record<string, string>;
  /** Files in `patches/` that differ from the project's. */
  changedPatches: string[];
};

/**
 * Native modules of the project that the build's commit did not have in the
 * same version, for a build whose fingerprint lists no modules. A module that
 * only the build has is no problem: an update cannot call into what its
 * JavaScript does not contain. Only what the commit held is known, not what
 * was uncommitted when the build was made.
 */
export function nativeModulesMissingAt(
  commit: CommitPackages,
  project: Fingerprint,
  projectDependencies: Record<string, string>,
): string[] {
  const missing = new Set<string>();
  for (const source of project.sources) {
    if (source.type !== "dir" || !isNativeModuleSource(source)) continue;
    const path = source.filePath ?? "";
    const folder = /node_modules\/\.bun\/(@?[^@/]+)@([^/+]+)/.exec(path);
    if (!folder) {
      // A local module: nothing at the commit to compare it with.
      missing.add(path);
      continue;
    }
    const name = folder[1]!.replace("+", "/");
    const spec = `${name}@${folder[2]}`;
    const patched = commit.changedPatches.some((file) =>
      decodeURIComponent(file).includes(`patches/${name}@`),
    );
    if (
      patched ||
      !commit.lock.includes(`["${spec}"`) ||
      (name in projectDependencies && !(name in commit.dependencies))
    ) {
      missing.add(spec);
    }
  }
  return [...missing].sort();
}

function normalizedSources(fingerprint: Fingerprint): Map<string, string> {
  const sources = new Map<string, string>();
  for (const source of fingerprint.sources) {
    if (isWindowsOnlySource(source)) continue;
    const location = stripBunStoreHashes(source.filePath ?? source.id ?? "");
    const value =
      source.type === "contents"
        ? stripBunStoreHashes(source.contents ?? "")
        : (source.hash ?? "");
    sources.set(`${source.type}:${location}`, value);
  }
  return sources;
}

/**
 * Sources that differ between the two fingerprints once bun store hashes are
 * removed, as `type:path` keys. Empty means the native code is the same.
 */
export function nativeDifferences(a: Fingerprint, b: Fingerprint): string[] {
  const left = normalizedSources(a);
  const right = normalizedSources(b);
  const keys = new Set([...left.keys(), ...right.keys()]);
  return [...keys].filter((key) => left.get(key) !== right.get(key)).sort();
}
