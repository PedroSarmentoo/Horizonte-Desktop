import { cloudClient, cloudSync, startAutoSync } from './syncedStorage';
import type { CloudBridge } from './cloudBridge';

const STARTUP_WAIT_MS = 4000;

export const cloudBridge: CloudBridge | null = {
  sync: cloudSync,
  client: cloudClient,
  /** Sincroniza ao abrir (espera um pouco para a tela já mostrar os dados novos) e depois a cada volta ao app. */
  async start() {
    // Limpa diários vindos de outro aparelho; precisa terminar antes de o app ler os dados.
    await cloudSync.prepare().catch(() => undefined);
    const first = cloudSync.sync();
    startAutoSync(false);
    await Promise.race([first, new Promise(resolve => setTimeout(resolve, STARTUP_WAIT_MS))]);
  },
};
