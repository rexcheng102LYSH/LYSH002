/// <reference types="vite/client" />

interface ElectronAppBridge {
  quit: () => Promise<{ ok: boolean }>;
}

interface Window {
  electronApp?: ElectronAppBridge;
}
