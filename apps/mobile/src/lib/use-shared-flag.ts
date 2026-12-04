import { useState } from "react";
import { useAnimatedReaction, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

/**
 * A boolean shared value as React state: the component re-renders only when
 * it flips. For what React must know about UI-thread state, such as whether
 * a view that hides itself on the UI thread is showing.
 */
export function useSharedFlag(flag: SharedValue<boolean>) {
  const [value, setValue] = useState(() => flag.value);
  useAnimatedReaction(
    () => flag.value,
    (now, previous) => {
      if (now !== previous) scheduleOnRN(setValue, now);
    },
    [flag],
  );
  return value;
}
