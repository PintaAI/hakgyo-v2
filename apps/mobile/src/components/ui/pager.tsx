import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";
import {
  type LayoutChangeEvent,
  PixelRatio,
  Platform,
  View,
} from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

export type PagerHandle = { scrollTo: (index: number) => void };

const isAndroid = Platform.OS === "android";
/** Android: how long the height takes to follow a page the pager settled on. */
const SETTLE_HEIGHT_MS = 180;

/**
 * A horizontal pager whose height follows the page in view: pages differ in
 * height, so it takes the height of the page in view and blends between
 * neighbours while it is dragged, instead of every page taking the tallest
 * one's height and leaving space under the short ones. Only the page in view
 * and its neighbours are mounted. Used by the quiz screens (`QuizPager`) and
 * Belajar's cohort cards.
 *
 * - `onIndexChange` reports the page a swipe lands on (as it passes halfway);
 *   `scrollTo` moves the pager from buttons, lists or a refused swipe, and
 *   leaves a page already in view alone so it never fights a gesture.
 * - `bleed` reaches out over the screen gutter so pages slide in from the
 *   screen edge; `gap` spaces pages apart.
 * - `position` lets the owner read the scroll offset in pages (page dots).
 *
 * Android stops a snap halfway when the scroll view's height changes while
 * the snap runs (`ReactHorizontalScrollView.onLayout` force-finishes its
 * scroller), which left the pager resting between two pages. So on Android
 * the height blends only while the finger drags; from the release it holds,
 * and once the snap has settled it eases to the page in view.
 */
export function Pager({
  ref,
  count,
  initialIndex = 0,
  swipeEnabled = true,
  gap = 0,
  bleed = 0,
  position: ownerPosition,
  accessibilityRole,
  onIndexChange,
  renderPage,
}: {
  ref?: Ref<PagerHandle>;
  count: number;
  initialIndex?: number;
  swipeEnabled?: boolean;
  gap?: number;
  bleed?: number;
  position?: SharedValue<number>;
  accessibilityRole?: "list";
  onIndexChange?: (index: number) => void;
  renderPage: (index: number) => ReactNode;
}) {
  const [pageWidth, setPageWidth] = useState(0);
  // Pages sit a gap apart; one swipe moves a page and its gap. Both are on
  // the pixel grid, so page k starts exactly k intervals of whole pixels in.
  const interval = pageWidth + PixelRatio.roundToNearestPixel(gap);
  // Android truncates snapToInterval to whole pixels, so an interval of
  // 917.9999 pixels would snap one pixel short per page: nudge it a quarter
  // pixel up to land on the pixel the pages are laid out on.
  const snapInterval = isAndroid
    ? interval + 0.25 / PixelRatio.get()
    : interval;
  const intervalValue = useSharedValue(interval);
  useEffect(() => {
    intervalValue.value = interval;
  }, [interval, intervalValue]);
  const list = useAnimatedRef<Animated.FlatList<number>>();
  /** Scroll offset in pages, for the height blend (and the owner's dots). */
  const ownPosition = useSharedValue(initialIndex);
  const position = ownerPosition ?? ownPosition;
  useEffect(() => {
    position.value = initialIndex;
    // Once: the scroll handler keeps it current from then on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Measured page heights by index; 0 until a page has laid out. */
  const heights = useSharedValue<number[]>([]);
  const pages = useMemo(
    () => Array.from({ length: count }, (_, page) => page),
    [count],
  );

  useImperativeHandle(
    ref,
    () => ({
      scrollTo: (index) => {
        // Already there (a swipe the owner accepted): leave the gesture be.
        if (pageWidth <= 0 || Math.round(position.value) === index) return;
        list.current?.scrollToOffset({
          offset: interval * index,
          animated: true,
        });
      },
    }),
    [interval, list, pageWidth, position],
  );

  const measureWidth = (event: LayoutChangeEvent) => {
    const nextWidth = PixelRatio.roundToNearestPixel(
      event.nativeEvent.layout.width,
    );
    if (nextWidth > 0 && nextWidth !== pageWidth) setPageWidth(nextWidth);
  };

  const measurePage = useCallback(
    (index: number, height: number) => {
      heights.modify((current) => {
        "worklet";
        if (current[index] === height) return current;
        const next = current.slice();
        next[index] = height;
        return next;
      });
    },
    [heights],
  );

  /** The height held through an Android snap; -1 while it follows the pages. */
  const heldHeight = useSharedValue(-1);
  /** The height of the page in view, blended between neighbours mid-swipe. */
  const height = useDerivedValue(() => {
    if (heldHeight.value >= 0) return heldHeight.value;
    const list = heights.value;
    const from = Math.max(0, Math.min(count - 1, Math.floor(position.value)));
    const to = Math.min(count - 1, from + 1);
    const progress = Math.max(0, Math.min(1, position.value - from));
    const fromHeight = list[from] || list[to] || 0;
    const toHeight = list[to] || fromHeight;
    return fromHeight + (toHeight - fromHeight) * progress;
  });

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      if (intervalValue.value > gap) {
        position.value = event.contentOffset.x / intervalValue.value;
      }
    },
    onEndDrag: () => {
      // The snap starts now: keep the height already on screen until it ends
      // (this also stops a settle still easing from the last swipe).
      if (isAndroid && height.value > 0) heldHeight.value = height.value;
    },
    onMomentumEnd: () => {
      if (!isAndroid || heldHeight.value < 0) return;
      const list = heights.value;
      const page = Math.max(0, Math.min(count - 1, Math.round(position.value)));
      const target = list[page] || heldHeight.value;
      heldHeight.value = withTiming(
        target,
        { duration: SETTLE_HEIGHT_MS },
        (finished) => {
          // Interrupted by the next swipe, which holds the height again.
          if (finished) heldHeight.value = -1;
        },
      );
    },
  });

  const reportIndex = useCallback(
    (index: number) => onIndexChange?.(index),
    [onIndexChange],
  );
  useAnimatedReaction(
    () => Math.round(position.value),
    (current, previous) => {
      if (previous !== null && current !== previous) {
        scheduleOnRN(reportIndex, current);
      }
    },
  );

  // Unmeasured: let the list size itself for the first layout.
  const heightStyle = useAnimatedStyle(() =>
    height.value > 0 ? { height: height.value } : {},
  );

  return (
    <View onLayout={measureWidth}>
      {pageWidth > 0 ? (
        <Animated.View style={[{ marginHorizontal: -bleed }, heightStyle]}>
          <Animated.FlatList
            accessibilityRole={accessibilityRole}
            // Over the gutter nothing clips a page as it slides by.
            style={{ overflow: "visible" }}
            ref={list}
            data={pages}
            // Page content lives in the owner: re-render the pages when it does.
            extraData={renderPage}
            horizontal
            decelerationRate="fast"
            disableIntervalMomentum
            snapToInterval={snapInterval}
            snapToAlignment="start"
            showsHorizontalScrollIndicator={false}
            // Pages keep their own height; the bleed pads the first and last.
            contentContainerStyle={{
              alignItems: "flex-start",
              paddingHorizontal: bleed,
            }}
            getItemLayout={(_, index) => ({
              index,
              length: interval,
              offset: interval * index,
            })}
            initialScrollIndex={initialIndex > 0 ? initialIndex : undefined}
            // Pages hold rich content: keep only the page in view and its
            // neighbours mounted.
            initialNumToRender={1}
            maxToRenderPerBatch={1}
            windowSize={3}
            keyExtractor={(page) => String(page)}
            onScroll={onScroll}
            scrollEventThrottle={16}
            scrollEnabled={swipeEnabled && count > 1}
            renderItem={({ item: page }) => (
              <View
                style={{
                  width: pageWidth,
                  marginRight: page < count - 1 ? gap : 0,
                }}
                onLayout={(event) =>
                  measurePage(page, event.nativeEvent.layout.height)
                }
              >
                {renderPage(page)}
              </View>
            )}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}
