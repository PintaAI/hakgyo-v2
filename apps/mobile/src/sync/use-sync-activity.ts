import { useEffect, useMemo, useState } from "react";

import { OTA_NEEDS_COLD_START, useOtaUpdateState } from "../lib/ota-updates";
import { useAppTheme } from "../providers/AppThemeProvider";
import { useMobileSync } from "../providers/MobileSyncProvider";
import { selectSyncActivity, type SyncActivity } from "./activity";
import { useSyncActivityPreview } from "./activity-preview";
import { useSyncIndex } from "./hooks";

/** Course titles of the active organization's learner index, by id. */
export function useIndexedCourseTitles() {
  return useIndexedCourses().courseTitles;
}

function useIndexedCourses() {
  const { activeOrganizationId } = useAppTheme();
  const index = useSyncIndex(activeOrganizationId);
  const hasIndex = Boolean(index.data);
  const courseTitles = useMemo(
    () =>
      Object.fromEntries(
        (index.data?.courses ?? []).map((course) => [course.id, course.title]),
      ),
    [index.data],
  );
  return { hasIndex, courseTitles };
}

/** What sync is doing right now that the learner should know about, or a downloaded app update. */
export function useSyncActivity(): SyncActivity | null {
  const {
    bundles,
    lastBundleBatch,
    outboxWaiting,
    pendingCount,
    refreshPhase,
  } = useMobileSync();
  const { hasIndex, courseTitles } = useIndexedCourses();
  const otaUpdate = useOtaUpdateState();
  // Nothing to press where the update waits for a cold start, so no notice.
  const appUpdate =
    OTA_NEEDS_COLD_START && otaUpdate?.status === "ready" ? null : otaUpdate;
  const [now, setNow] = useState(Date.now);
  const activity = selectSyncActivity({
    bundles,
    lastBundleBatch,
    outboxWaiting,
    pendingCount,
    refreshPhase,
    hasIndex,
    courseTitles,
    appUpdate,
    now,
  });

  // A new batch arrives with a fresh clock; a summary hides once it expires.
  useEffect(() => setNow(Date.now()), [lastBundleBatch]);
  const expiresAt = activity?.expiresAt;
  useEffect(() => {
    if (!expiresAt) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.max(0, expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [expiresAt]);

  const preview = useSyncActivityPreview();
  return __DEV__ && preview ? preview : activity;
}
