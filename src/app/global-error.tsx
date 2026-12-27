"use client";

import { useSyncExternalStore } from "react";
import { MessagePage } from "@/components/message-page";
import { BUTTON, PRIMARY } from "@/components/styles";
import { ThemeProvider } from "@/components/theme-provider";
import { cn } from "@/lib/utils";
import { MessagePage as en } from "../../messages/en.json";
import { MessagePage as fr } from "../../messages/fr.json";
import { jakarta } from "./font";
import "./globals.css";

const neverChanges = () => () => {};
const browserIsFrench = () => navigator.language.toLowerCase().startsWith("fr");

/**
 * Last resort, when the layout itself fails (US-17.2). It replaces the whole document, translations included:
 * it brings its own styles and picks the language from the browser.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  const french = useSyncExternalStore(neverChanges, browserIsFrench, () => false);
  const texts = french ? fr : en;
  return (
    <html lang={french ? "fr" : "en"} className={`${jakarta.variable} antialiased`} suppressHydrationWarning>
      <body className="flex flex-col">
        <title>Smart Board</title>
        <ThemeProvider>
          <MessagePage title={texts.errorTitle} text={texts.errorText}>
            <button type="button" onClick={() => retry()} className={cn(BUTTON, PRIMARY)}>
              {texts.retry}
            </button>
          </MessagePage>
        </ThemeProvider>
      </body>
    </html>
  );
}
