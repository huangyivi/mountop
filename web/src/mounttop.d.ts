import type { MounttopApi } from '../../electron/preload';

declare global {
  interface Window {
    mounttop: MounttopApi;
  }
}

export {};
