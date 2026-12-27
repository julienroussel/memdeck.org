import type { useRegisterSW as RealUseRegisterSW } from "virtual:pwa-register/react";
import { useState } from "react";
import type { RegisterSWOptions } from "vite-plugin-pwa/types";

export const useRegisterSW = (
  _options?: RegisterSWOptions
): ReturnType<typeof RealUseRegisterSW> => ({
  needRefresh: useState(false),
  offlineReady: useState(false),
  updateServiceWorker: (_reloadPage?: boolean): Promise<void> =>
    Promise.resolve(),
});
