import { createContext, useContext, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

/** Points per second the text moves while it slides (as on the web). */
const SPEED = 30;
/** How long the text rests at each end. */
const PAUSE_MS = 1600;
/**
 * Slides this many times, then rests at its start with an ellipsis. An endless slide redraws
 * the screen every frame for as long as it shows (on Android, the whole
 * window), which costs the screen under it its smooth scrolling.
 */
const ROUNDS = 2;
/** A text far wider than any screen, so its own width can be measured. */
const MEASURE_WIDTH = 4000;

/**
 * Whether the marquees below this are in front of the learner. The sidebar
 * stays mounted behind the screen while it is closed, where sliding titles
 * would redraw the window every frame, unseen: it turns them off until it
 * opens.
 */
export const MarqueeActiveContext = createContext(true);

/**
 * Keeps text on one line. When it is wider than its box it slides to its end
 * and back, pausing at both ends, `ROUNDS` times; with reduced motion it is
 * cut off with an ellipsis instead. Mirrors `MarqueeText` on the web.
 */
export function MarqueeText({
  children,
  className,
  align = "left",
}: {
  children: string;
  className?: string;
  /** Where text that fits sits in its box. */
  align?: "left" | "center";
}) {
  const reduceMotion = useReducedMotion();
  const [boxWidth, setBoxWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const overflow = Math.ceil(textWidth - boxWidth);
  const distance = boxWidth > 0 && overflow > 1 ? overflow : 0;
  // After its last round it stays put, cut off with an ellipsis.
  const [rested, setRested] = useState(false);
  const active = useContext(MarqueeActiveContext);
  // Shown again (the sidebar reopened), it slides again.
  useEffect(() => {
    if (!active) setRested(false);
  }, [active]);
  const slides = distance > 0 && !reduceMotion && !rested && active;

  const offset = useSharedValue(0);
  useEffect(() => {
    offset.value = 0;
    if (!slides) return;
    const leg = {
      duration: (distance / SPEED) * 1000,
      easing: Easing.inOut(Easing.quad),
    };
    offset.value = withRepeat(
      withSequence(
        withDelay(PAUSE_MS, withTiming(-distance, leg)),
        withDelay(PAUSE_MS, withTiming(0, leg)),
      ),
      ROUNDS,
      false,
      (finished) => {
        if (finished) scheduleOnRN(setRested, true);
      },
    );
    return () => cancelAnimation(offset);
  }, [distance, offset, slides]);
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value }],
  }));

  return (
    <View
      className="overflow-hidden"
      onLayout={(event) => setBoxWidth(event.nativeEvent.layout.width)}
    >
      {/* Measured off screen at its natural width. */}
      <View
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={styles.measure}
      >
        <Text
          className={className}
          numberOfLines={1}
          onLayout={(event) => setTextWidth(event.nativeEvent.layout.width)}
          style={styles.natural}
        >
          {children}
        </Text>
      </View>
      {slides ? (
        // A point to spare, so rounding never cuts the last letter.
        <Animated.View style={[{ width: Math.ceil(textWidth) + 1 }, slide]}>
          <Text className={className} numberOfLines={1}>
            {children}
          </Text>
        </Animated.View>
      ) : (
        <Text
          className={className}
          numberOfLines={1}
          style={{ textAlign: align }}
        >
          {children}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  measure: {
    position: "absolute",
    left: 0,
    top: 0,
    width: MEASURE_WIDTH,
    opacity: 0,
  },
  natural: { alignSelf: "flex-start" },
});
