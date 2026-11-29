/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SYNC_API_BASE_URL?: string;
  readonly VITE_REGISTER_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<{}, {}, any>;
  export default component;
}
