// Learning happens in the native app; the web only hands learners over to it.
// The iPhone app is on the App Store. `playStore` stays null until the Android
// app is published; until then Android users join the Google Play closed test:
// they join the Google Group the test is shared with, opt in as a tester, then
// install from Google Play.
export const mobileAppStoreLinks: {
  appStore: string;
  playStore: string | null;
  androidBeta: {
    /**
     * Public Google Group; only its members can opt in. Its about page, since
     * the group home tells a signed-out visitor they have no permission.
     */
    group: string;
    /** Play opt-in page, where a group member becomes a tester. */
    optIn: string;
    /** The listing, which installs only for testers until release. */
    install: string;
  } | null;
} = {
  // Keep the country: the app is sold only in Indonesia and South Korea, and
  // without one browsers get a 404.
  appStore: "https://apps.apple.com/id/app/hakgyo/id6759476908",
  playStore: null,
  androidBeta: {
    group: "https://groups.google.com/g/hakgyo-beta-testers/about",
    optIn: "https://play.google.com/apps/testing/com.rorez.hakgyo",
    install: "https://play.google.com/store/apps/details?id=com.rorez.hakgyo",
  },
};

/** The install steps on the app page, which the Android beta needs. */
export const appInstallGuidePath = "/aplikasi#pasang";

export const mobileAppScheme = "hakgyo";

/** Web page that hands a learner over to the app for one course. */
export function appHandoffPath(courseId: string) {
  return `/open/courses/${encodeURIComponent(courseId)}`;
}

/** Custom-scheme deep link handled by `apps/mobile/app/courses/[courseId].tsx`. */
export function appCourseDeepLink(courseId: string) {
  return `${mobileAppScheme}://courses/${encodeURIComponent(courseId)}`;
}

/** Custom-scheme deep link handled by `apps/mobile/app/courses/[courseId]/items/[courseItemId].tsx`. */
export function appCourseItemDeepLink(courseId: string, courseItemId: string) {
  return `${appCourseDeepLink(courseId)}/items/${encodeURIComponent(courseItemId)}`;
}

/**
 * Chrome on Android resolves `intent:` URLs and, when no installed app handles
 * the scheme, silently navigates to the fallback instead of showing an error.
 * No package is pinned so both the dev and production builds can answer it.
 */
export function androidCourseIntent(courseId: string, fallbackUrl: string) {
  return [
    `intent://courses/${encodeURIComponent(courseId)}#Intent`,
    `scheme=${mobileAppScheme}`,
    `S.browser_fallback_url=${encodeURIComponent(fallbackUrl)}`,
    "end",
  ].join(";");
}

export type HandoffPlatform = "ios" | "android" | "desktop";

export function detectHandoffPlatform(
  userAgent: string,
  maxTouchPoints = 0,
): HandoffPlatform {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
  // iPadOS reports a desktop Safari user agent but has a touch screen.
  if (/macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios";
  return "desktop";
}
