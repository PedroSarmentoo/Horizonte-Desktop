// Ponte para a nuvem. No PC (web) a sincronização é feita pelo servidor local, então não há nada aqui.
// No celular, lib/cloudBridge.native.ts expõe o motor de sincronização.
import type { CloudSync } from './cloudSync';
import type { createCloudClient } from './cloudClient';

export type CloudBridge = { sync: CloudSync; client: ReturnType<typeof createCloudClient>; start: () => Promise<void> };
export const cloudBridge: CloudBridge | null = null;
