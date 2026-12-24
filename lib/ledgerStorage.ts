import AsyncStorage from '@react-native-async-storage/async-storage';
import { Account, Transaction } from '@/constants/types';
const keys = ['@horizonte:transactions', '@horizonte:accounts'];
const journalKey = '@horizonte:ledger_journal';
const corruptJournalKey = '@horizonte:ledger_journal_corrupt';
type Pairs = readonly (readonly [string, string | null])[];
async function restore(previous: Pairs) {
    await AsyncStorage.multiSet(previous.filter((p): p is [
        string,
        string
    ] => p[1] !== null));
    await AsyncStorage.multiRemove(previous.filter(p => p[1] === null).map(p => p[0]));
    await AsyncStorage.removeItem(journalKey);
}
function validPairs(value: unknown, expected: readonly string[]): value is Pairs {
    return Array.isArray(value) && value.length === expected.length && value.every((p, i) => Array.isArray(p) && p[0] === expected[i] && (p[1] === null || typeof p[1] === 'string'));
}
/**
 * O diário guarda o estado anterior (para desfazer) e o novo (para saber se a gravação já terminou).
 * Formato antigo: só a lista do estado anterior.
 */
export async function recoverLedgerWrite() {
    const raw = await AsyncStorage.getItem(journalKey);
    if (!raw)
        return;
    let journal: unknown;
    try {
        journal = JSON.parse(raw);
    }
    catch {
        journal = null;
    }
    const previous = Array.isArray(journal) ? journal : (journal as { previous?: unknown } | null)?.previous;
    const next = Array.isArray(journal) ? undefined : (journal as { next?: unknown } | null)?.next;
    if (!validPairs(previous, keys)) {
        // Diário ilegível: guarda uma cópia, solta o diário e segue com os dados atuais em vez de travar o app.
        await AsyncStorage.setItem(corruptJournalKey, raw);
        await AsyncStorage.removeItem(journalKey);
        return;
    }
    if (validPairs(next, keys)) {
        const current = await AsyncStorage.multiGet(keys);
        if (current.every(([key, value], i) => key === next[i][0] && value === next[i][1])) {
            // O app fechou depois de gravar tudo e antes de apagar o diário: a gravação valeu, não desfazer.
            await AsyncStorage.removeItem(journalKey);
            return;
        }
        // Valor que não é nem o anterior nem o novo: a nuvem já juntou outra coisa. Desfazer apagaria isso.
        if (current.some(([, value], i) => value !== next[i][1] && value !== previous[i][1])) {
            await AsyncStorage.removeItem(journalKey);
            return;
        }
    }
    await restore(previous);
}
export async function commitLedger(transactions: Transaction[], accounts: Account[]) {
    await recoverLedgerWrite();
    const previous = await AsyncStorage.multiGet(keys);
    const next: [string, string][] = [[keys[0], JSON.stringify(transactions)], [keys[1], JSON.stringify(accounts)]];
    await AsyncStorage.setItem(journalKey, JSON.stringify({ previous, next }));
    try {
        await AsyncStorage.multiSet(next);
        await AsyncStorage.removeItem(journalKey);
    }
    catch (error) {
        try {
            await restore(previous);
        }
        catch {
            // Falha real e o desfazer também falhou: o diário passa a mandar desfazer na próxima abertura, mesmo que o estado pareça completo.
            await AsyncStorage.setItem(journalKey, JSON.stringify({ previous })).catch(() => undefined);
        }
        throw error;
    }
}
