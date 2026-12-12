declare const __ASSETS__: string;

/** File address with the asset version on it; see vite.config.ts. */
export const fresh = (url: string) => `${url}?v=${__ASSETS__}`;
