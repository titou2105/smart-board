import { appIcon } from "@/lib/app-icon";

// The iPhone's home screen icon (180 px, iOS rounds the corners itself), served at /apple-icon (US-5.3).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return appIcon(size.width);
}
