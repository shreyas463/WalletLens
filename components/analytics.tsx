"use client";

import * as React from "react";
import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * GoatCounter page-view tracking.
 *
 * Chosen because it sets no cookies and stores no personal data, so the app
 * needs no consent banner — which matters for a page that is otherwise about
 * someone's bank balances.
 *
 * Renders nothing unless NEXT_PUBLIC_GOATCOUNTER_CODE is set, so local
 * development and preview builds are never counted.
 */

declare global {
  interface Window {
    goatcounter?: {
      count: (opts: { path: string; title?: string; referrer?: string }) => void;
      no_onload?: boolean;
    };
  }
}

const CODE = process.env.NEXT_PUBLIC_GOATCOUNTER_CODE;

export function Analytics() {
  if (!CODE) return null;
  return (
    <React.Suspense fallback={null}>
      <GoatCounter />
    </React.Suspense>
  );
}

function GoatCounter() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const loaded = React.useRef(false);

  React.useEffect(() => {
    // The script's own onload counter fires once per document. Client-side
    // navigation never reloads the document, so every route change after the
    // first would go uncounted without this.
    if (!loaded.current) {
      loaded.current = true;
      return;
    }
    window.goatcounter?.count({ path: pathname, title: document.title });
  }, [pathname, searchParams]);

  return (
    <Script
      data-goatcounter={`https://${CODE}.goatcounter.com/count`}
      src="//gc.zgo.at/count.js"
      strategy="afterInteractive"
    />
  );
}
