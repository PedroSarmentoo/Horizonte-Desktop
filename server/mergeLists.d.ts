export type MergePrefer = 'local' | 'cloud';

/** Informa se a chave suporta junção de listas por id. */
export function isMergeable(key: string): boolean;

/** Faz junção de três vias (base, local, remoto) de listas identificadas por id. */
export function merge3(
  key: string,
  baseText: string | null | undefined,
  localText: string,
  remoteText: string,
  prefer?: MergePrefer
): string | null;
