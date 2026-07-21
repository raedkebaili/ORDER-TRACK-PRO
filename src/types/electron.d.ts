// Type declarations for the API exposed by electron-app/preload.js on
// `window.electronAPI` when the Next.js app runs inside the Electron desktop
// shell. In a regular browser, `window.electronAPI` is simply `undefined`,
// so all consumers must optional-chain (`window.electronAPI?.foo`).
export {};

declare global {
  interface Window {
    electronAPI?: {
      platform: string;
      isElectron: true;
      minimize: () => void;
      maximize: () => void;
      close: () => void;
      notify: (title: string, body: string) => void;
      /**
       * Subscribe to keyboard-shortcut actions triggered from the Electron
       * application menu (F2 = new order, F6 = dashboard, etc).
       * Returns an unsubscribe function.
       */
      onShortcut: (callback: (action: string) => void) => () => void;
    };
  }
}
