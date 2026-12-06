import { appIcon, ICON_SIZES } from "@/lib/app-icon";

// Home screen icons for Android (US-5.3): one image per size, served at /icon/192 and /icon/512.
export function generateImageMetadata() {
  return ICON_SIZES.map((size) => ({ id: String(size), size: { width: size, height: size }, contentType: "image/png" }));
}

export default async function Icon({ id }: { id: Promise<string | number> }) {
  return appIcon(Number(await id));
}
