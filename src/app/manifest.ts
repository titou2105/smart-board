import type { MetadataRoute } from "next";
import { APP_COLORS } from "@/lib/app-colors";
import { ICON_SIZES } from "@/lib/app-icon";

/**
 * Web app manifest (US-5.3): what lets the phone install Smart Board on its home screen
 * and open it full screen, like an app. Served at /manifest.webmanifest.
 * English only: the manifest is one file for everyone, the app itself follows the phone's language.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Smart Board",
    short_name: "Smart Board",
    description: "Say it, it's sorted. A to-do list where the assistant prepares your task and shows what's missing.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: APP_COLORS.background,
    theme_color: APP_COLORS.background,
    icons: ICON_SIZES.flatMap((size) => [
      { src: `/icon/${size}`, sizes: `${size}x${size}`, type: "image/png", purpose: "any" as const },
      { src: `/icon/${size}`, sizes: `${size}x${size}`, type: "image/png", purpose: "maskable" as const },
    ]),
  };
}
