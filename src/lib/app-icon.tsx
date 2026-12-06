import { ImageResponse } from "next/og";
import { APP_COLORS } from "@/lib/app-colors";

/** The two sizes Android and the manifest ask for, served at /icon/192 and /icon/512 (src/app/icon.tsx). */
export const ICON_SIZES = [192, 512] as const;

/**
 * The home screen icon (US-5.3), drawn in code: a check mark on the accent color.
 * Full-bleed background, check mark in the middle 50%: phones can crop it into a circle
 * or a rounded square ("maskable") without cutting the mark.
 */
export function appIcon(size: number) {
  const mark = Math.round(size * 0.5);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: APP_COLORS.primary }}>
        <svg width={mark} height={mark} viewBox="0 0 24 24" fill="none" stroke={APP_COLORS.primaryForeground} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 12.5l5 5L20 6.5" />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
