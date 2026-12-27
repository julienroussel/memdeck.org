import { useEffect } from "react";
import { ALL_CARDS } from "../types/playingcard";

// On a first visit the page is not SW-controlled (no `clientsClaim`), and the SW
// install precaches every face, so a preload then would fetch each one twice.
const shouldPreload = (): boolean => {
  try {
    // lib.dom types this as always present; it is absent outside secure contexts.
    const container: ServiceWorkerContainer | undefined =
      navigator.serviceWorker;
    return !container || container.controller !== null;
  } catch {
    return true;
  }
};

export const useCardImagePreload = (): void => {
  useEffect(() => {
    if (!shouldPreload()) {
      return;
    }

    const preload = () => {
      for (const card of ALL_CARDS) {
        const img = new Image();
        img.src = card.image;
      }
    };

    if ("requestIdleCallback" in window) {
      const id = requestIdleCallback(preload);
      return () => cancelIdleCallback(id);
    }

    const id = setTimeout(preload, 1);
    return () => clearTimeout(id);
  }, []);
};
