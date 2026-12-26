/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />
/// <reference types="vite-plugin-pwa/info" />

interface ImportMetaEnv {
  /** Cartella dei file GTFS pubblicati dalla GitHub Action, con "/" finale */
  readonly VITE_GTFS_BASE_URL?: string
}
