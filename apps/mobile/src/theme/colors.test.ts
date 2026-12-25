import { describe, expect, test } from "bun:test";

import {
  DEFAULT_ORGANIZATION_THEME,
  createOrganizationThemeTokens,
  getContrastRatio,
} from "@hakgyo/shared";

import { solidActionColors, themeColors } from "./colors";

describe("solidActionColors", () => {
  test("a neutral primary in dark mode uses the foreground, not mid grey", () => {
    const colors = themeColors.dark;
    const solid = solidActionColors(colors, "dark");
    expect(solid).toEqual({
      fill: colors.foreground,
      label: colors.background,
    });
    expect(getContrastRatio(solid.fill, solid.label)).toBeGreaterThan(7);
  });

  test("light mode and a colored brand keep their primary", () => {
    const brand = createOrganizationThemeTokens(
      { ...DEFAULT_ORGANIZATION_THEME, primary: "#2563EB" },
      "dark",
    );
    for (const [colors, scheme] of [
      [themeColors.light, "light"],
      [brand, "dark"],
    ] as const) {
      expect(solidActionColors(colors, scheme)).toEqual({
        fill: colors.primary,
        label: colors.primaryForeground,
      });
    }
  });
});
