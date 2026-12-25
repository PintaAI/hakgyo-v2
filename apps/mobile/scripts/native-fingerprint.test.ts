import { describe, expect, test } from "bun:test";

import {
  type CommitPackages,
  type Fingerprint,
  lacksNativeModules,
  nativeDifferences,
  nativeModulesMissingAt,
  recordsNativeModules,
  stripBunStoreHashes,
  withoutNativeModules,
} from "./native-fingerprint";

const OLD_IMAGE =
  "../../node_modules/.bun/expo-image@57.0.5+e580465744f14a6c/node_modules/expo-image/ios";
const NEW_IMAGE =
  "../../node_modules/.bun/expo-image@57.0.5+ef67d21525dac52a/node_modules/expo-image/ios";

function fingerprint(
  imageDir: string,
  overrides: Partial<Record<string, string>> = {},
): Fingerprint {
  return {
    hash: imageDir,
    sources: [
      { type: "dir", filePath: imageDir, hash: overrides.dirHash ?? "aaa" },
      {
        type: "contents",
        id: "expoAutolinkingConfig:ios",
        contents:
          overrides.autolinking ??
          JSON.stringify({
            modules: [{ packageName: "expo-image", podspecDir: imageDir }],
          }),
      },
      {
        type: "contents",
        id: "expoConfig",
        contents: overrides.config ?? '{"name":"Hakgyo"}',
      },
    ],
  };
}

describe("stripBunStoreHashes", () => {
  test("drops the peer hash and keeps name and version", () => {
    expect(stripBunStoreHashes(NEW_IMAGE)).toBe(
      "../../node_modules/.bun/expo-image@57.0.5/node_modules/expo-image/ios",
    );
    expect(
      stripBunStoreHashes(
        "node_modules/.bun/@expo+ui@57.0.25+ef67d21525dac52a/node_modules/@expo/ui",
      ),
    ).toBe("node_modules/.bun/@expo+ui@57.0.25/node_modules/@expo/ui");
  });
});

describe("nativeDifferences", () => {
  test("ignores moved bun store folders", () => {
    expect(
      nativeDifferences(fingerprint(OLD_IMAGE), fingerprint(NEW_IMAGE)),
    ).toEqual([]);
  });

  test("reports a module version change", () => {
    const upgraded = NEW_IMAGE.replace("57.0.5", "57.0.6");
    expect(
      nativeDifferences(fingerprint(OLD_IMAGE), fingerprint(upgraded)),
    ).toEqual([
      "contents:expoAutolinkingConfig:ios",
      "dir:../../node_modules/.bun/expo-image@57.0.5/node_modules/expo-image/ios",
      "dir:../../node_modules/.bun/expo-image@57.0.6/node_modules/expo-image/ios",
    ]);
  });

  test("reports changed native sources and config", () => {
    expect(
      nativeDifferences(
        fingerprint(OLD_IMAGE),
        fingerprint(NEW_IMAGE, {
          dirHash: "bbb",
          config: '{"name":"Hakgyo 2"}',
        }),
      ),
    ).toEqual([
      "contents:expoConfig",
      "dir:../../node_modules/.bun/expo-image@57.0.5/node_modules/expo-image/ios",
    ]);
  });
});

describe("fingerprints made on Windows", () => {
  const pluginFile = (filePath: string) => ({
    type: "file" as const,
    filePath,
    hash: "ccc",
    reasons: ["expoConfigPlugins"],
  });
  const withSource = (filePath: string): Fingerprint => {
    const base = fingerprint(NEW_IMAGE);
    return { ...base, sources: [...base.sources, pluginFile(filePath)] };
  };

  test("ignores the tooling files only Windows records", () => {
    const windows = withSource(
      "../../node_modules/.bun/@babel+core@7.29.7+631cdf598ada32d6/node_modules/@babel/core/lib/index.js",
    );
    expect(nativeDifferences(windows, fingerprint(NEW_IMAGE))).toEqual([]);
  });

  test("keeps a native module that Windows also records as a plugin", () => {
    const expo = (reasons: string[]): Fingerprint => {
      const base = fingerprint(NEW_IMAGE);
      const source = {
        type: "dir" as const,
        filePath:
          "../../node_modules/.bun/expo@57.0.30+ef67d21525dac52a/node_modules/expo",
        hash: "ddd",
        reasons,
      };
      return { ...base, sources: [...base.sources, source] };
    };
    expect(
      nativeDifferences(
        expo(["expoAutolinkingIos"]),
        expo(["expoAutolinkingIos", "expoConfigPlugins"]),
      ),
    ).toEqual([]);
  });

  test("still reports a config plugin of our own", () => {
    expect(
      nativeDifferences(
        withSource("plugins/with-widget.js"),
        fingerprint(NEW_IMAGE),
      ),
    ).toEqual(["file:plugins/with-widget.js"]);
  });
});

describe("a build that recorded no native modules", () => {
  const module = (folder: string) => ({
    type: "dir" as const,
    filePath: `../../node_modules/.bun/${folder}/node_modules/x/android`,
    hash: "aaa",
    reasons: ["expoAutolinkingAndroid"],
  });
  const config = (id: string, reason: string) => ({
    type: "contents" as const,
    id,
    contents: "{}",
    reasons: [reason],
  });
  const expoConfig = config("expoConfig", "expoConfig");
  const project: Fingerprint = {
    hash: "project",
    sources: [
      expoConfig,
      module("expo-image@57.0.5+ef67d21525dac52a"),
      module("@expo+ui@57.0.25+ef67d21525dac52a"),
      config("expoAutolinkingConfig:android", "expoAutolinkingAndroid"),
      config("rncoreAutolinkingConfig:android", "rncoreAutolinkingAndroid"),
    ],
  };
  const dependencies = { "expo-image": "~57.0.3", "@expo/ui": "~57.0.25" };
  const commit: CommitPackages = {
    lock: '"@expo/ui": ["@expo/ui@57.0.25", ""],\n"expo-image": ["expo-image@57.0.5", ""],',
    dependencies,
    changedPatches: [""],
  };
  const missing = (overrides: Partial<CommitPackages>, from = project) =>
    nativeModulesMissingAt({ ...commit, ...overrides }, from, dependencies);

  test("is recognised, and the rest of it still compares", () => {
    const build: Fingerprint = { hash: "build", sources: [expoConfig] };
    expect(lacksNativeModules(build)).toBe(true);
    expect(recordsNativeModules(build)).toBe(false);
    expect(lacksNativeModules(project)).toBe(false);
    expect(recordsNativeModules(project)).toBe(true);
    expect(nativeDifferences(build, withoutNativeModules(project))).toEqual([]);
  });

  test("matches when its commit has the same modules", () => {
    expect(missing({})).toEqual([]);
    // One the project dropped since then does no harm.
    expect(
      missing({ dependencies: { ...dependencies, "expo-camera": "1" } }),
    ).toEqual([]);
    expect(
      missing({ changedPatches: ["patches/@better-auth%2Fcimd@1.7.2.patch"] }),
    ).toEqual([]);
  });

  test("reports an upgraded, added, patched or local module", () => {
    expect(
      missing({ lock: commit.lock.replace("image@57.0.5", "image@57.0.4") }),
    ).toEqual(["expo-image@57.0.5"]);
    expect(missing({ dependencies: { "@expo/ui": "~57.0.25" } })).toEqual([
      "expo-image@57.0.5",
    ]);
    expect(
      missing({ changedPatches: ["patches/@expo%2Fui@57.0.25.patch"] }),
    ).toEqual(["@expo/ui@57.0.25"]);
    const local = { ...module(""), filePath: "modules/widget/android" };
    expect(
      missing({}, { ...project, sources: [...project.sources, local] }),
    ).toEqual(["modules/widget/android"]);
  });
});
