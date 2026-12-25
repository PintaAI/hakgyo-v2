import { Pressable, Text, View } from "react-native";

import {
  getLearningItemTypeMeta,
  type LearningItemType,
} from "../../lib/learning-item-type";
import { useAppTheme } from "../../providers/AppThemeProvider";
import { Badge } from "../ui/badge";
import { MarqueeText } from "../ui/marquee-text";
import { Chevron } from "../learning-ui";
import { SymbolIcon } from "../ui/symbol-icon";

function typeIcon(type: LearningItemType) {
  if (type === "VOCABULARY_SET") return "character.book.closed.fill";
  if (type === "ASSESSMENT") return "checkmark.seal.fill";
  return "doc.text.fill";
}

// Shared learning-item row: icon circle + connecting rail + title + detail
// with the per-type highlight colors (border/soft background tint, glyph,
// label). Used by the course outline list and the practice library.
export function LearningItemRow({
  title,
  type,
  typeLabel,
  statusText,
  completed,
  locked = false,
  highlighted = false,
  isLast,
  detailLines = 2,
  titleLines = 1,
  showChevron = true,
  onPress,
  disabled,
  accessibilityHint,
  badge,
}: {
  title: string;
  type: LearningItemType;
  typeLabel?: string;
  statusText?: string;
  completed: boolean;
  locked?: boolean;
  highlighted?: boolean;
  isLast: boolean;
  detailLines?: number;
  titleLines?: number;
  showChevron?: boolean;
  onPress: () => void;
  disabled?: boolean;
  accessibilityHint?: string;
  /** A red mark beside the title, such as "Diperbarui". */
  badge?: string;
}) {
  const { colors } = useAppTheme();
  const meta = getLearningItemTypeMeta(type);
  // Hangul makes the line taller than Latin text: with less than 24pt, Android
  // cuts the tails off g, j, p and y in a title that mixes both.
  const titleClass = `text-[15px] font-semibold leading-6 ${highlighted ? "text-primary" : "text-foreground"}`;
  return (
    <View className={isLast ? "pb-1" : "pb-6"}>
      {!isLast ? (
        <View className="absolute bottom-0 left-5 top-8 w-0.5 bg-border" />
      ) : null}
      <View
        className={`flex-row ${highlighted ? "-mx-1 -my-2 rounded-xl bg-primary/10 px-1 py-2" : ""}`}
      >
        <View className="w-10 items-center">
          <View
            className={`size-8 items-center justify-center rounded-full border ${completed ? "border-primary bg-primary" : locked ? "border-border bg-background" : `${meta.borderClass} ${meta.softClass}`}`}
          >
            <SymbolIcon
              name={
                completed ? "checkmark" : locked ? "lock.fill" : typeIcon(type)
              }
              size={14}
              tintColor={
                completed
                  ? colors.primaryForeground
                  : locked
                    ? colors.mutedForeground
                    : colors.primary
              }
              weight="semibold"
            />
          </View>
        </View>
        <Pressable
          accessibilityHint={accessibilityHint}
          accessibilityRole="button"
          accessibilityState={disabled ? { disabled } : undefined}
          className="min-w-0 flex-1 pl-3 active:opacity-60"
          disabled={disabled}
          onPress={onPress}
        >
          <View className="flex-row items-start gap-3">
            <View className="min-w-0 flex-1 gap-0.5">
              {/* One line slides when it is too long to read whole. */}
              {titleLines === 1 ? (
                <MarqueeText className={titleClass}>{title}</MarqueeText>
              ) : (
                <Text className={titleClass} numberOfLines={titleLines}>
                  {title}
                </Text>
              )}
              <Text
                className="text-xs leading-4 text-muted-foreground"
                numberOfLines={detailLines}
              >
                {/* An empty `typeLabel` leaves the type out, for lists of one
                    type. */}
                {typeLabel === "" ? null : (
                  <Text className={`font-semibold ${meta.textClass}`}>
                    {typeLabel ?? meta.label}
                  </Text>
                )}
                {statusText
                  ? typeLabel === ""
                    ? statusText
                    : ` · ${statusText}`
                  : null}
              </Text>
            </View>
            {badge ? (
              <Badge tone="destructive" size="sm">
                {badge}
              </Badge>
            ) : null}
            {showChevron ? <Chevron className="pt-0.5" /> : null}
          </View>
        </Pressable>
      </View>
    </View>
  );
}
