import { appInstallGuidePath, mobileAppStoreLinks } from "~/lib/mobile-app";
import { cn } from "~/lib/utils";

/**
 * App Store and Google Play links. Before the Google Play listing is public,
 * its badge links to the steps that join the Android beta, or reads "Segera
 * hadir" when there is no beta either.
 */
export function StoreBadges({ className }: { className?: string }) {
  const stores = [
    {
      name: "App Store",
      action: "Unduh di",
      href: mobileAppStoreLinks.appStore,
    },
    mobileAppStoreLinks.playStore || !mobileAppStoreLinks.androidBeta
      ? {
          name: "Google Play",
          action: "Unduh di",
          href: mobileAppStoreLinks.playStore,
        }
      : {
          name: "Google Play",
          action: "Beta Android di",
          href: appInstallGuidePath,
        },
  ];

  return (
    <div className={cn("mt-2 grid grid-cols-2 gap-2", className)}>
      {stores.map((store) =>
        store.href ? (
          <a
            key={store.name}
            href={store.href}
            className="bg-foreground text-background rounded-lg px-3 py-2 leading-tight"
          >
            <span className="block text-[10px] opacity-70">{store.action}</span>
            <span className="block text-sm font-semibold">{store.name}</span>
          </a>
        ) : (
          <span
            key={store.name}
            aria-disabled="true"
            className="border-border text-muted-foreground rounded-lg border border-dashed px-3 py-2 leading-tight"
          >
            <span className="block text-[10px]">Segera hadir di</span>
            <span className="block text-sm font-semibold">{store.name}</span>
          </span>
        ),
      )}
    </div>
  );
}
