/**
 * Colors the phone uses outside the page (US-5.3): splash screen, status bar, home screen icon.
 * The manifest and the icons cannot read CSS variables, so the values are copied from the generated
 * theme (src/app/theme.css). app-colors.test.ts fails if the theme changes and these are not updated.
 */
export const APP_COLORS = {
  /** --background of the light theme: splash screen and status bar. */
  background: "#f7f7f5",
  /** --background of the dark theme: status bar when the phone is in dark mode. */
  backgroundDark: "#111113",
  /** --primary of the light theme (accent): the icon's background. */
  primary: "#4f46e5",
  /** --primary-foreground of the light theme: the check mark on the icon. */
  primaryForeground: "#ffffff",
} as const;
