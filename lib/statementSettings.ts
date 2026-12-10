import AsyncStorage from '@react-native-async-storage/async-storage';

export const STATEMENT_IMPORT_KEY = '@horizonte:statement_import';

/** Lembra a categoria escolhida para cada descrição de extrato. */
export async function loadCategoryMemory(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(STATEMENT_IMPORT_KEY);
    const memory = raw ? JSON.parse(raw)?.categoryMemory : null;
    if (!memory || typeof memory !== 'object' || Array.isArray(memory)) return {};
    return Object.fromEntries(Object.entries(memory).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  } catch { return {}; }
}

export async function saveCategoryMemory(categoryMemory: Record<string, string>) {
  await AsyncStorage.setItem(STATEMENT_IMPORT_KEY, JSON.stringify({ categoryMemory }));
}
