import AsyncStorage from '@react-native-async-storage/async-storage';
import { CatalogEntry, sanitizeCatalog } from './statementImport';

export const STATEMENT_IMPORT_KEY = '@horizonte:statement_import';

export interface StatementSettings { categoryMemory: Record<string, string>; catalog: CatalogEntry[] }

export async function loadStatementSettings(): Promise<StatementSettings> {
  try {
    const raw = await AsyncStorage.getItem(STATEMENT_IMPORT_KEY);
    const data = raw ? JSON.parse(raw) : null;
    const memory = data?.categoryMemory;
    return {
      categoryMemory: memory && typeof memory === 'object' && !Array.isArray(memory)
        ? Object.fromEntries(Object.entries(memory).filter(([, v]) => typeof v === 'string')) as Record<string, string> : {},
      catalog: sanitizeCatalog(data?.catalog),
    };
  } catch { return { categoryMemory: {}, catalog: [] }; }
}

/** Grava só os campos informados, preservando os demais. */
export async function saveStatementSettings(change: Partial<StatementSettings>) {
  const current = await loadStatementSettings();
  await AsyncStorage.setItem(STATEMENT_IMPORT_KEY, JSON.stringify({ ...current, ...change }));
}

export const loadCategoryMemory = async () => (await loadStatementSettings()).categoryMemory;
export const saveCategoryMemory = (categoryMemory: Record<string, string>) => saveStatementSettings({ categoryMemory });
