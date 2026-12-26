import { useEffect, useRef, useState } from "react";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Image } from "expo-image";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { EmptyState, ProgressBar } from "../learning-ui";
import { useContentRenderer } from "./context";
import { SymbolIcon } from "../ui/symbol-icon";
import { useAppTheme } from "../../providers/AppThemeProvider";

const assetUrlPrefix = "hakgyo-asset:";

type ResolvedSource =
  | { status: "empty" | "loading" | "error"; url: null }
  | { status: "ready"; url: string };

function useResolvedSource(source?: string): ResolvedSource {
  const { resolveAssetUrl } = useContentRenderer();
  const [resolved, setResolved] = useState<ResolvedSource>(() => {
    if (!source) return { status: "empty", url: null };
    if (!source.startsWith(assetUrlPrefix)) {
      return { status: "ready", url: source };
    }
    return { status: "loading", url: null };
  });

  useEffect(() => {
    let active = true;
    if (!source) {
      setResolved({ status: "empty", url: null });
      return () => {
        active = false;
      };
    }
    if (!source.startsWith(assetUrlPrefix)) {
      setResolved({ status: "ready", url: source });
      return () => {
        active = false;
      };
    }
    if (!resolveAssetUrl) {
      setResolved({ status: "error", url: null });
      return () => {
        active = false;
      };
    }

    setResolved({ status: "loading", url: null });
    void resolveAssetUrl(source.slice(assetUrlPrefix.length))
      .then((url) => {
        if (!active) return;
        setResolved(
          url ? { status: "ready", url } : { status: "error", url: null },
        );
      })
      .catch(() => {
        if (active) setResolved({ status: "error", url: null });
      });

    return () => {
      active = false;
    };
  }, [resolveAssetUrl, source]);

  return resolved;
}

export function assetSource(assetId: string) {
  return assetId ? `${assetUrlPrefix}${assetId}` : "";
}

/** Tallest box (width / height) an uncropped image gets; a taller one is letterboxed. */
const minContainedAspectRatio = 0.6;

/** Natural ratios by source, so a remounted image (paging a quiz) does not jump. */
const naturalAspectRatios = new Map<string, number>();

/**
 * An image in its box. The default crops to 4:3, which suits illustrations.
 * Use `aspect="auto"` with `fit="contain"` when the learner must see all of it,
 * such as a sign, table or chart in a question.
 */
export function ContentImage({
  accessibilityLabel,
  aspect = "4:3",
  caption,
  fit = "cover",
  source,
}: {
  accessibilityLabel: string;
  aspect?: "auto" | "square" | "4:3" | "3:2";
  caption?: string;
  fit?: "cover" | "contain";
  source?: string;
}) {
  const resolved = useResolvedSource(source);
  const [measured, setMeasured] = useState<{ ratio: number; source: string }>();
  const naturalAspectRatio =
    (measured && measured.source === source
      ? measured.ratio
      : source && naturalAspectRatios.get(source)) || 4 / 3;
  const aspectRatio =
    aspect === "auto"
      ? fit === "contain"
        ? Math.max(naturalAspectRatio, minContainedAspectRatio)
        : naturalAspectRatio
      : aspect === "square"
        ? 1
        : aspect === "3:2"
          ? 3 / 2
          : 4 / 3;

  return (
    <View className="gap-2">
      <View
        className="w-full overflow-hidden rounded-xl bg-muted"
        style={{ aspectRatio }}
      >
        {resolved.status === "ready" ? (
          <Image
            accessibilityIgnoresInvertColors
            accessibilityLabel={accessibilityLabel}
            cachePolicy="memory-disk"
            className="h-full w-full"
            contentFit={fit}
            onLoad={(event) => {
              if (aspect !== "auto" || !source) return;
              const { height, width } = event.source;
              if (!(height > 0 && width > 0)) return;
              const ratio = width / height;
              naturalAspectRatios.set(source, ratio);
              setMeasured({ ratio, source });
            }}
            source={{ uri: resolved.url }}
            style={{ width: "100%", height: "100%" }}
            transition={0}
          />
        ) : resolved.status === "loading" ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator />
          </View>
        ) : (
          <View className="flex-1 items-center justify-center px-5">
            <Text className="text-center text-sm text-muted-foreground">
              Gambar tidak tersedia
            </Text>
          </View>
        )}
      </View>
      {caption ? (
        <Text className="text-center text-xs leading-5 text-muted-foreground">
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

function formatTime(seconds: number) {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const minutes = Math.floor(safeSeconds / 60);
  return `${minutes}:${Math.floor(safeSeconds % 60)
    .toString()
    .padStart(2, "0")}`;
}

function AudioPlayer({
  caption,
  fileName,
  url,
}: {
  caption?: string;
  fileName?: string;
  url: string;
}) {
  const { colors } = useAppTheme();
  const player = useAudioPlayer(url, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const started = useRef(false);
  useEffect(() => {
    if (status.isLoaded && !started.current) {
      started.current = true;
      player.play();
    }
  }, [player, status.isLoaded]);

  return (
    <View className="gap-3 rounded-xl border border-border bg-muted/40 p-4">
      <View className="flex-row items-center gap-3">
        <Pressable
          accessibilityLabel={status.playing ? "Jeda audio" : "Putar audio"}
          accessibilityRole="button"
          className="size-11 items-center justify-center rounded-full bg-primary"
          disabled={!status.isLoaded && !status.isBuffering}
          onPress={() => {
            if (status.playing) {
              player.pause();
            } else {
              if (status.didJustFinish) void player.seekTo(0);
              player.play();
            }
          }}
        >
          {status.isBuffering ? (
            <ActivityIndicator color={colors.primaryForeground} size="small" />
          ) : (
            <SymbolIcon
              name={status.playing ? "pause.fill" : "play.fill"}
              size={18}
              tintColor={colors.primaryForeground}
            />
          )}
        </Pressable>
        <View className="min-w-0 flex-1 gap-1.5">
          <Text className="font-bold text-foreground" numberOfLines={1}>
            {fileName || "Audio"}
          </Text>
          <ProgressBar
            track="border"
            value={status.duration ? status.currentTime / status.duration : 0}
          />
          <Text className="text-xs tabular-nums text-muted-foreground">
            {formatTime(status.currentTime)} / {formatTime(status.duration)}
          </Text>
        </View>
      </View>
      {caption ? (
        <Text className="text-sm leading-5 text-muted-foreground">
          {caption}
        </Text>
      ) : null}
      {status.error ? (
        <Text className="text-xs text-destructive">Audio tidak tersedia</Text>
      ) : null}
    </View>
  );
}

export function ContentAudio({
  caption,
  fileName,
  source,
}: {
  caption?: string;
  fileName?: string;
  source?: string;
}) {
  const { colors } = useAppTheme();
  const resolved = useResolvedSource(source);
  const [activeUrl, setActiveUrl] = useState<string | null>(null);

  if (resolved.status === "loading") {
    return (
      <View className="min-h-24 items-center justify-center rounded-xl bg-muted/40">
        <ActivityIndicator />
      </View>
    );
  }
  if (resolved.status !== "ready") {
    return <EmptyState variant="dashed">Audio tidak tersedia</EmptyState>;
  }

  if (activeUrl !== resolved.url) {
    return (
      <Pressable
        accessibilityLabel={`Putar ${fileName || "audio"}`}
        accessibilityRole="button"
        className="flex-row items-center gap-3 rounded-xl border border-border bg-muted/40 p-4"
        onPress={() => setActiveUrl(resolved.url)}
      >
        <View className="size-11 items-center justify-center rounded-full bg-primary">
          <SymbolIcon
            name="play.fill"
            size={18}
            tintColor={colors.primaryForeground}
          />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="font-bold text-foreground" numberOfLines={1}>
            {fileName || "Audio"}
          </Text>
          {caption ? (
            <Text className="text-sm text-muted-foreground">{caption}</Text>
          ) : null}
        </View>
      </Pressable>
    );
  }

  return (
    <AudioPlayer
      caption={caption}
      fileName={fileName}
      key={resolved.url}
      url={resolved.url}
    />
  );
}

export function ContentFile({
  fileName,
  source,
}: {
  fileName?: string;
  source?: string;
}) {
  const resolved = useResolvedSource(source);
  const { onOpenUrl } = useContentRenderer();

  return (
    <Pressable
      accessibilityRole="link"
      className="flex-row items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 p-4"
      disabled={resolved.status !== "ready"}
      onPress={() => {
        if (resolved.status === "ready") void onOpenUrl(resolved.url);
      }}
    >
      <View className="min-w-0 flex-1">
        <Text className="font-bold text-foreground" numberOfLines={2}>
          {fileName || "Buka file"}
        </Text>
        <Text className="mt-1 text-xs text-muted-foreground">
          {resolved.status === "loading"
            ? "Menyiapkan…"
            : "Ketuk untuk membuka"}
        </Text>
      </View>
      <Text className="text-lg text-muted-foreground">↗</Text>
    </Pressable>
  );
}
