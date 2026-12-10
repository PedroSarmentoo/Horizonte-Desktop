import { findPotentialPurchaseDuplicate, PossiblePurchaseDuplicateError } from '@/lib/duplicates';
// hooks/useStore.ts
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Transaction, Account, Tag, DEFAULT_TAGS, Project, Goal, NotificationPreferences, UserSettings } from '@/constants/types';
import * as NotificationService from '../services/notificationService';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { addMonths, addYears, addWeeks, addDays, setDate } from 'date-fns';
import { getInvoiceTotal } from '@/lib/utils';
import { invoiceMonth, shiftMonth } from '@/lib/cardInvoices';
import { createRecordId, MAX_RECURRENCES } from '@/lib/transactionInput';
import { financialDate, dayKey } from '@/lib/financialDate';
import { buildFinancialIndex, calculateAccountBalances, EMPTY_PROJECT } from '@/lib/financialIndex';
import { useToday } from './useToday';
import { prepareCardPayment, reverseRecordedPayment, CardPaymentRequest } from '@/lib/cardPayment';
import { commitLedger } from '@/lib/ledgerStorage';
import { commitProjectChange, recoverProjectWrite } from '@/lib/projectStorage';
import { commitGoalChange, recoverGoalWrite } from '@/lib/goalStorage';
import { recoverPendingRestore, restoreBackup as restoreBackupStorage } from '@/lib/backup';

const STORAGE_KEYS = {
  TRANSACTIONS: '@horizonte:transactions',
  ACCOUNTS: '@horizonte:accounts',
  MONTHLY_BUDGETS: '@horizonte:monthly_budgets',
  SHOW_PENDING: '@horizonte:show_pending',
  TAGS: '@horizonte:tags',
  ONBOARDING: '@horizonte:onboarding',
  PROJECTS: '@horizonte:projects',
  NOTIFICATION_PREFS: '@horizonte:notification_prefs',
  GOALS: '@horizonte:goals',
  HOME_LAYOUT: '@horizonte:home_layout',
  TOTAIS_LAYOUT: '@horizonte:totais_layout',
  USER_SETTINGS: '@horizonte:user_settings',
};

const DEFAULT_USER_SETTINGS: UserSettings = {
  dailyAllowance: 0,
  safetyMargin: 0,
};

const DEFAULT_ACCOUNTS: Account[] = [];
const DEFAULT_TRANSACTIONS: Transaction[] = [];
const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  dailyReminders: false,
  dailyReminderTime: { hour: 20, minute: 0 },
  expenseReminders: false,
  expenseReminderTime: { hour: 9, minute: 0 },
  creditCardAlerts: false,
  creditCardAlertTime: { hour: 8, minute: 0 }
};

export function useStore() {
  const cardWriteLock = useRef(false);
  const [transactions, setTransactionsState] = useState<Transaction[]>([]);
  const [storedAccounts, setAccountsState] = useState<Account[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [goals, setGoals] = useState<any[]>([]);
  const [tags, setTags] = useState<Tag[]>(DEFAULT_TAGS);
  const [monthlyBudgets, setMonthlyBudgets] = useState<Record<string, number>>({});
  const [showPending, setShowPendingState] = useState<boolean>(true);
  const [hasSeenOnboarding, setHasSeenOnboarding] = useState<boolean>(false);
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFS);
  const [homeLayout, setHomeLayout] = useState<any[]>([
    { id: 'balance', visible: true },
    { id: 'accounts', visible: true },
    { id: 'projects', visible: true },
    { id: 'goals', visible: true },
    { id: 'transactions', visible: true },
  ]);
  const [totaisLayout, setTotaisLayout] = useState<any[]>([
    { id: 'stats', visible: true },
    { id: 'category', visible: true },
    { id: 'period', visible: true },
  ]);

  const [userSettings, setUserSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [loading, setLoading] = useState(true);
  const transactionsRef = useRef<Transaction[]>([]);
  const accountsRef = useRef<Account[]>([]);
  const financialWriteQueue = useRef(Promise.resolve());
  const setTransactions = useCallback((data: Transaction[]) => {
    transactionsRef.current = data;
    setTransactionsState(data);
  }, []);
  const setAccounts = useCallback((data: Account[]) => {
    accountsRef.current = data;
    setAccountsState(data);
  }, []);
  const enqueueFinancialWrite = useCallback(<T,>(operation: () => Promise<T>) => {
    const write = financialWriteQueue.current.then(operation);
    financialWriteQueue.current = write.then(() => undefined, () => undefined);
    return write;
  }, []);
  const projectsRef = useRef<Project[]>([]);
  const goalsRef = useRef<Goal[]>([]);
  const tagsRef = useRef<Tag[]>([]);
  const projectWriteQueue = useRef(Promise.resolve());
  const goalWriteQueue = useRef(Promise.resolve());
  const tagWriteQueue = useRef(Promise.resolve());

  projectsRef.current = projects;
  goalsRef.current = goals;
  tagsRef.current = tags;

  const today = useToday();
  const financialIndex = useMemo(() => buildFinancialIndex(storedAccounts, transactions, goals, financialDate(today)), [storedAccounts, transactions, goals, today]);
  const accounts = useMemo(() => storedAccounts.map(account => ({ ...account, balance: financialIndex.balances.get(account.id) || 0 })), [storedAccounts, financialIndex]);
  // --- MÉTODOS DE PROCESSAMENTO BASE (Sincronização) ---

  // 👉 REESCRITA SÊNIOR: Função Mestre Única para Sincronização de Saldo
  // Garante que o saldo bancário reflita apenas dinheiro real hoje (pago e data <= hoje).
  const syncBalances = useCallback(async (currentTransactions: Transaction[], currentAccounts: Account[]) => {
    const updatedAccounts = calculateAccountBalances(currentAccounts, currentTransactions);

    await AsyncStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(updatedAccounts));
    setAccounts(updatedAccounts);
    return updatedAccounts;
  }, []);

  // --- MÉTODOS DE SALVAMENTO ---

  const saveTransactions = useCallback(async (data: Transaction[]) => {
    if (cardWriteLock.current) throw new Error('Aguarde a gravação do pagamento.');
    await AsyncStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(data));
    transactionsRef.current = data;
    setTransactions(data);
  }, []);

  const saveAccounts = useCallback(async (data: Account[]) => {
    await AsyncStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(data));
    setAccounts(data);
  }, []);

  const saveProjects = useCallback(async (data: Project[]) => {
    await AsyncStorage.setItem(STORAGE_KEYS.PROJECTS, JSON.stringify(data));
    projectsRef.current = data;
    setProjects(data);
  }, []);

  const saveTags = useCallback(async (data: Tag[]) => {
    await AsyncStorage.setItem(STORAGE_KEYS.TAGS, JSON.stringify(data));
    tagsRef.current = data;
    setTags(data);
  }, []);

  const saveNotificationPreferences = useCallback(async (data: NotificationPreferences) => {
    await AsyncStorage.setItem(STORAGE_KEYS.NOTIFICATION_PREFS, JSON.stringify(data));
    setNotificationPreferences(data);
  }, []);

  const saveMonthlyBudget = useCallback(
    async (year: number, month: number, value: number) => {
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const updatedBudgets = { ...monthlyBudgets, [key]: value };

      setMonthlyBudgets(updatedBudgets);
      await AsyncStorage.setItem(
        STORAGE_KEYS.MONTHLY_BUDGETS,
        JSON.stringify(updatedBudgets),
      );
    },
    [monthlyBudgets],
  );

  const toggleNotificationPreference = useCallback(async (key: keyof NotificationPreferences, value: boolean) => {
    const updated = { ...notificationPreferences, [key]: value };

    if (key === 'dailyReminders') {
      if (value) await NotificationService.scheduleDailyReminder(updated.dailyReminderTime.hour, updated.dailyReminderTime.minute);
      else await NotificationService.cancelDailyReminder();
    } else if (key === 'expenseReminders') {
      if (value) await NotificationService.scheduleExpenseReminder(updated.expenseReminderTime.hour, updated.expenseReminderTime.minute);
      else await NotificationService.cancelExpenseReminder();
    } else if (key === 'creditCardAlerts') {
      if (value) await NotificationService.scheduleCreditCardAlert(updated.creditCardAlertTime.hour, updated.creditCardAlertTime.minute);
      else await NotificationService.cancelCreditCardAlert();
    }

    await saveNotificationPreferences(updated);
  }, [notificationPreferences, saveNotificationPreferences]);

  const updateNotificationTime = useCallback(async (key: 'dailyReminderTime' | 'expenseReminderTime' | 'creditCardAlertTime', hour: number, minute: number) => {
    const updated = { ...notificationPreferences, [key]: { hour, minute } };

    if (key === 'dailyReminderTime' && updated.dailyReminders) {
      await NotificationService.scheduleDailyReminder(hour, minute);
    } else if (key === 'expenseReminderTime' && updated.expenseReminders) {
      await NotificationService.scheduleExpenseReminder(hour, minute);
    } else if (key === 'creditCardAlertTime' && updated.creditCardAlerts) {
      await NotificationService.scheduleCreditCardAlert(hour, minute);
    }

    await saveNotificationPreferences(updated);
  }, [notificationPreferences, saveNotificationPreferences]);

  const scheduleEnabledNotifications = useCallback(async (preferences: NotificationPreferences) => {
    if (!(await NotificationService.hasNotificationPermission())) return;

    await Promise.all([
      preferences.dailyReminders
        ? NotificationService.scheduleDailyReminder(preferences.dailyReminderTime.hour, preferences.dailyReminderTime.minute)
        : NotificationService.cancelDailyReminder(),
      preferences.expenseReminders
        ? NotificationService.scheduleExpenseReminder(preferences.expenseReminderTime.hour, preferences.expenseReminderTime.minute)
        : NotificationService.cancelExpenseReminder(),
      preferences.creditCardAlerts
        ? NotificationService.scheduleCreditCardAlert(preferences.creditCardAlertTime.hour, preferences.creditCardAlertTime.minute)
        : NotificationService.cancelCreditCardAlert(),
    ]);
  }, []);

  const enqueueProjectWrite = useCallback(<T,>(operation: () => Promise<T>) => {
    const write = projectWriteQueue.current.then(operation);
    projectWriteQueue.current = write.then(() => undefined, () => undefined);
    return write;
  }, []);

  const addProject = useCallback((project: Omit<Project, 'id'>) => enqueueProjectWrite(async () => {
    const newProject: Project = {
      ...project,
      id: `project-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    const updated = [...projectsRef.current, newProject];
    await saveProjects(updated);
    projectsRef.current = updated;
    return newProject;
  }), [enqueueProjectWrite, saveProjects]);

  const updateProject = useCallback((updatedProject: Project) => enqueueProjectWrite(async () => {
    const updated = projectsRef.current.map(p => p.id === updatedProject.id ? updatedProject : p);
    if (updated.length === projectsRef.current.length && !projectsRef.current.some(p => p.id === updatedProject.id)) {
      throw new Error('Projeto não encontrado.');
    }
    await saveProjects(updated);
    projectsRef.current = updated;
  }), [enqueueProjectWrite, saveProjects]);

  const deleteProject = useCallback((id: string) => enqueueProjectWrite(() => enqueueFinancialWrite(async () => {
    const currentProjects = projectsRef.current;
    if (!currentProjects.some(project => project.id === id)) throw new Error('Projeto não encontrado.');

    const updatedProjects = currentProjects.filter(project => project.id !== id);
    const updatedTransactions = transactionsRef.current.map(tx =>
      tx.projectId === id ? { ...tx, projectId: undefined } : tx
    );
    await commitProjectChange(updatedProjects, updatedTransactions);
    projectsRef.current = updatedProjects;
    transactionsRef.current = updatedTransactions;
    setProjects(updatedProjects);
    setTransactions(updatedTransactions);
  })), [enqueueProjectWrite, enqueueFinancialWrite]);

  // --- MÉTODOS PARA METAS (GOALS) ---
  const saveGoals = useCallback(async (newGoals: Goal[]) => {
    await AsyncStorage.setItem(STORAGE_KEYS.GOALS, JSON.stringify(newGoals));
    goalsRef.current = newGoals;
    setGoals(newGoals);
  }, []);

  const enqueueGoalWrite = useCallback(<T,>(operation: () => Promise<T>) => {
    const write = goalWriteQueue.current.then(operation);
    goalWriteQueue.current = write.then(() => undefined, () => undefined);
    return write;
  }, []);

  const addGoal = useCallback((goal: Omit<Goal, 'id'>) => enqueueGoalWrite(async () => {
    const newGoal: Goal = { ...goal, id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
    const updated = [...goalsRef.current, newGoal];
    await saveGoals(updated);
    return newGoal;
  }), [enqueueGoalWrite, saveGoals]);

  const updateGoal = useCallback((updatedGoal: Goal) => enqueueGoalWrite(async () => {
    if (!goalsRef.current.some(goal => goal.id === updatedGoal.id)) throw new Error('Meta não encontrada.');
    await saveGoals(goalsRef.current.map(goal => goal.id === updatedGoal.id ? updatedGoal : goal));
  }), [enqueueGoalWrite, saveGoals]);

  const deleteGoal = useCallback((id: string) => enqueueGoalWrite(() => enqueueFinancialWrite(async () => {
    if (!goalsRef.current.some(goal => goal.id === id)) throw new Error('Meta não encontrada.');
    const updatedGoals = goalsRef.current.filter(goal => goal.id !== id);
    const updatedTransactions = transactionsRef.current.map(tx => {
      if (tx.goalIds && tx.goalIds.includes(id)) {
        const newGoalIds = tx.goalIds.filter(gid => gid !== id);
        return { ...tx, goalIds: newGoalIds.length > 0 ? newGoalIds : undefined };
      }
      return tx;
    });
    
    await commitGoalChange(updatedGoals, updatedTransactions);
    goalsRef.current = updatedGoals;
    transactionsRef.current = updatedTransactions;
    setGoals(updatedGoals);
    setTransactions(updatedTransactions);
  })), [enqueueGoalWrite, enqueueFinancialWrite]);

  const updateHomeLayout = useCallback(async (newLayout: any[]) => {
    setHomeLayout(newLayout);
    await AsyncStorage.setItem(STORAGE_KEYS.HOME_LAYOUT, JSON.stringify(newLayout));
  }, []);

  const updateTotaisLayout = useCallback(async (newLayout: any[]) => {
    setTotaisLayout(newLayout);
    await AsyncStorage.setItem(STORAGE_KEYS.TOTAIS_LAYOUT, JSON.stringify(newLayout));
  }, []);

  const saveUserSettings = useCallback(async (data: UserSettings) => {
    await AsyncStorage.setItem(STORAGE_KEYS.USER_SETTINGS, JSON.stringify(data));
    setUserSettings(data);
  }, []);

  const calculateAvailableCashForMonth = useCallback((targetMonth: number, targetYear: number) => {
    const currentTotalBalance = accounts.reduce((sum, a) => {
      if (a.type === 'cartao_credito') return sum;

      return sum + a.balance;
    }, 0);

    let projectedRevenues = 0;
    let projectedExpenses = 0;

    // APLICANDO A REGRA DE OURO: Ignorar completamente tudo que já foi pago (pois já está no Saldo Real das contas)
    const pendentes = transactions.filter(tx => tx.paid === false);

    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    pendentes.forEach(tx => {

      const txDate = financialDate(tx.date);
      const txYear = txDate.getFullYear();
      const txMonth = txDate.getMonth();

      // Projeta apenas transações que vencem até o final do mês alvo
      if (txYear < targetYear || (txYear === targetYear && txMonth <= targetMonth)) {
        if (tx.type === 'receita') {
          projectedRevenues += tx.amount;
        } else if (tx.type === 'despesa' || tx.type === 'transferencia') {
          // Extra: se a transação pendente for no cartão de crédito, ela não sai do saldo agora, 
          // ela só sai quando a fatura é paga. Mas o usuário quer abater despesas futuras do banco.
          // Como as faturas de cartão viram despesas na conta corrente, podemos ou não abater aqui. 
          // Para segurança máxima do orçamento base zero, consideramos a despesa.
          projectedExpenses += tx.amount;
        }
      }
    });

    const monthsAccumulated = (targetYear - currentYear) * 12 + (targetMonth - currentMonth) + 1;
    const validMonthsAccumulated = Math.max(1, monthsAccumulated); // Proteção contra meses passados

    const totalDailyAllowance = userSettings.dailyAllowance * validMonthsAccumulated;
    const totalSafetyMargin = userSettings.safetyMargin * validMonthsAccumulated;

    const rawEndBalance = currentTotalBalance + projectedRevenues - projectedExpenses;
    const available = rawEndBalance - totalDailyAllowance - totalSafetyMargin;

    return Math.max(available, 0);
  }, [accounts, transactions, userSettings]);

  const getMonthBreakdown = useCallback((targetMonth: number, targetYear: number) => {
    const currentTotalBalance = accounts.reduce((sum, a) => {
      if (a.type === 'cartao_credito') return sum;

      return sum + a.balance;
    }, 0);

    let projectedRevenues = 0;
    let projectedExpenses = 0;

    const pendentes = transactions.filter(tx => tx.paid === false);
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    pendentes.forEach(tx => {

      const txDate = financialDate(tx.date);
      const txYear = txDate.getFullYear();
      const txMonth = txDate.getMonth();

      if (txYear < targetYear || (txYear === targetYear && txMonth <= targetMonth)) {
        if (tx.type === 'receita') {
          projectedRevenues += tx.amount;
        } else if (tx.type === 'despesa' || tx.type === 'transferencia') {
          projectedExpenses += tx.amount;
        }
      }
    });

    const monthsAccumulated = (targetYear - currentYear) * 12 + (targetMonth - currentMonth) + 1;
    const validMonthsAccumulated = Math.max(1, monthsAccumulated);

    const totalDailyAllowance = userSettings.dailyAllowance * validMonthsAccumulated;
    const totalSafetyMargin = userSettings.safetyMargin * validMonthsAccumulated;

    const rawEndBalance = currentTotalBalance + projectedRevenues - projectedExpenses;
    const rawAvailable = rawEndBalance - totalDailyAllowance - totalSafetyMargin;

    return {
      initialBalance: currentTotalBalance,
      projectedRevenues,
      projectedExpenses,
      totalDailyAllowance,
      totalSafetyMargin,
      rawAvailable
    };
  }, [accounts, transactions, userSettings]);



  const calculateAvailableCash = useCallback(() => {
    const now = new Date();
    return calculateAvailableCashForMonth(now.getMonth(), now.getFullYear());
  }, [calculateAvailableCashForMonth]);

  const updateUserSettings = useCallback(async (updates: Partial<UserSettings>) => {
    const updated = { ...userSettings, ...updates };
    await saveUserSettings(updated);
  }, [userSettings, saveUserSettings]);



  // --- DEMAIS MÉTODOS ---

  const completeOnboarding = useCallback(async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.ONBOARDING, JSON.stringify(true));
    setHasSeenOnboarding(true);
  }, []);
  const addAccount = useCallback(
    (acc: Account) => enqueueFinancialWrite(async () => {
      const accounts = accountsRef.current;
      const transactions = transactionsRef.current;
      const updatedAccounts = [...accounts, acc];
      let finalTransactions = transactions;

      if (acc.type !== "cartao_credito" && acc.balance !== 0) {
        const now = new Date();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

        const adjustmentTx: Transaction = {
          id: `adj-${Date.now()}`,
          description: "Saldo Inicial",
          amount: Math.abs(acc.balance),
          type: acc.balance > 0 ? "receita" : "despesa",
          date: startOfMonth.toISOString(),
          accountId: acc.id,
          paid: true,
          recurrence: "unica",
          isAdjustment: true,
        };
        finalTransactions = [adjustmentTx, ...transactions];
      }

      const nextAccounts = calculateAccountBalances(updatedAccounts, finalTransactions);
      await commitLedger(finalTransactions, nextAccounts);
      setTransactions(finalTransactions);
      setAccounts(nextAccounts);
    }),
    [enqueueFinancialWrite, accounts, transactions],
  );

  const updateAccount = useCallback(
    (updatedAcc: Account, skipAdjustment = false) => enqueueFinancialWrite(async () => {
      const accounts = accountsRef.current;
      const transactions = transactionsRef.current;
      const oldAcc = accounts.find((a) => a.id === updatedAcc.id);
      if (!oldAcc) throw new Error('Conta não encontrada.');

      if (
        oldAcc.type !== updatedAcc.type &&
        transactions.some(tx => tx.accountId === updatedAcc.id || tx.targetAccountId === updatedAcc.id)
      ) {
        throw new Error('Não é possível alterar o tipo de uma conta que possui lançamentos.');
      }

      let finalTransactions = transactions;
      if (
        !skipAdjustment &&
        updatedAcc.type !== "cartao_credito" &&
        updatedAcc.balance !== oldAcc.balance
      ) {
        const diff = updatedAcc.balance - oldAcc.balance;
        const adjustmentTx: Transaction = {
          id: `adj-${Date.now()}`,
          description: "Ajuste de Saldo",
          amount: Math.abs(diff),
          type: diff > 0 ? "receita" : "despesa",
          date: new Date().toISOString(),
          accountId: updatedAcc.id,
          paid: true,
          recurrence: "unica",
          isAdjustment: true,
        };
        finalTransactions = [adjustmentTx, ...transactions];
      }

      const updatedAccounts = accounts.map((a) =>
        a.id === updatedAcc.id ? updatedAcc : a,
      );
      const nextAccounts = calculateAccountBalances(updatedAccounts, finalTransactions);
      await commitLedger(finalTransactions, nextAccounts);
      setTransactions(finalTransactions);
      setAccounts(nextAccounts);
    }),
    [enqueueFinancialWrite, accounts, transactions],
  );

  const deleteAccount = useCallback(
    (id: string) => enqueueFinancialWrite(async () => {
      const accounts = accountsRef.current;
      const transactions = transactionsRef.current;
      const targetAcc = accounts.find(a => a.id === id);
      if (!targetAcc) throw new Error('Conta não encontrada.');
      if (accounts.length <= 1) throw new Error('É necessário manter pelo menos uma conta.');
      if (transactions.some(tx => tx.accountId === id || tx.targetAccountId === id)) {
        throw new Error('Esta conta possui lançamentos. Reatribua ou exclua os lançamentos antes de removê-la.');
      }

      const updatedAccounts = accounts.filter((a) => a.id !== id);
      await commitLedger(transactions, updatedAccounts);
      setAccounts(updatedAccounts);
    }),
    [enqueueFinancialWrite, accounts, transactions],
  );

  const setPrimaryAccount = useCallback(
    (id: string) => enqueueFinancialWrite(async () => {
      const accounts = accountsRef.current;
      const transactions = transactionsRef.current;
      const accIndex = accounts.findIndex((a) => a.id === id);
      if (accIndex <= 0) return;
      if (accounts[accIndex].type === 'cartao_credito') {
        throw new Error('Cartão de crédito não pode ser definido como conta principal.');
      }

      const updated = [...accounts];
      const [acc] = updated.splice(accIndex, 1);
      updated.unshift(acc);

      await saveAccounts(updated);
    }),
    [enqueueFinancialWrite, accounts, saveAccounts],
  );

  const loadData = useCallback(async () => {
    try {
      await recoverPendingRestore();
      await recoverProjectWrite();
      await recoverGoalWrite();
      const [
        txRaw,
        accRaw,
        budgetsRaw,
        showPendingRaw,
        tagsRaw,
        onboardingRaw,
        projectsRaw,
        notifPrefsRaw,
        goalsRaw,
        homeLayoutRaw,
        totaisLayoutRaw,
        userSettingsRaw
      ] = await AsyncStorage.multiGet([
          STORAGE_KEYS.TRANSACTIONS,
          STORAGE_KEYS.ACCOUNTS,
          STORAGE_KEYS.MONTHLY_BUDGETS,
          STORAGE_KEYS.SHOW_PENDING,
          STORAGE_KEYS.TAGS,
          STORAGE_KEYS.ONBOARDING,
          STORAGE_KEYS.PROJECTS,
          STORAGE_KEYS.NOTIFICATION_PREFS,
          STORAGE_KEYS.GOALS,
          STORAGE_KEYS.HOME_LAYOUT,
          STORAGE_KEYS.TOTAIS_LAYOUT,
          STORAGE_KEYS.USER_SETTINGS,
        ]);

      const loadedTransactions = txRaw[1] ? JSON.parse(txRaw[1]) : DEFAULT_TRANSACTIONS;
      const loadedAccounts = accRaw[1] ? JSON.parse(accRaw[1]) : DEFAULT_ACCOUNTS;
      const loadedTags = tagsRaw[1] ? JSON.parse(tagsRaw[1]) : DEFAULT_TAGS;
      const loadedProjects = projectsRaw[1] ? JSON.parse(projectsRaw[1]) : [];
      const loadedGoals = goalsRaw[1] ? JSON.parse(goalsRaw[1]) : [];

      setTransactions(loadedTransactions);
      setAccounts(loadedAccounts);
      setTags(loadedTags);
      setProjects(loadedProjects);
      setGoals(loadedGoals);
      setMonthlyBudgets(budgetsRaw[1] ? JSON.parse(budgetsRaw[1]) : {});
      setHasSeenOnboarding(onboardingRaw[1] ? JSON.parse(onboardingRaw[1]) : false);

      if (showPendingRaw[1] !== null) {
        setShowPendingState(JSON.parse(showPendingRaw[1]));
      }

      if (notifPrefsRaw[1] !== null) {
        const prefs = JSON.parse(notifPrefsRaw[1]);
        setNotificationPreferences(prefs);
        await scheduleEnabledNotifications(prefs);
      }

      if (homeLayoutRaw[1] !== null) {
        setHomeLayout(JSON.parse(homeLayoutRaw[1]));
      }

      if (totaisLayoutRaw && totaisLayoutRaw[1] !== null) {
        setTotaisLayout(JSON.parse(totaisLayoutRaw[1]));
      }



      if (userSettingsRaw && userSettingsRaw[1] !== null) {
        setUserSettings(JSON.parse(userSettingsRaw[1]));
      }

      // Vencimento não confirma pagamento. Reconstrói somente o saldo realizado.
      await syncBalances(loadedTransactions, loadedAccounts);
    } catch (e) {
      console.error("Erro ao carregar dados:", e);
    } finally {
      setLoading(false);
    }
  }, [scheduleEnabledNotifications, syncBalances]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const restoreBackup = useCallback(async (input: unknown) => {
    const data = await restoreBackupStorage(input);
    setTransactions(data.transactions);
    setAccounts(data.accounts);
    setTags(data.tags);
    setProjects(data.projects);
    setGoals(data.goals);
    setMonthlyBudgets(data.monthlyBudgets);
    setShowPendingState(data.showPending);
    setHasSeenOnboarding(data.hasSeenOnboarding);
    setNotificationPreferences(data.notificationPreferences);
    setHomeLayout(data.homeLayout);
    setTotaisLayout(data.totaisLayout);
    setUserSettings(data.userSettings);
    const prefs = data.notificationPreferences;
    // Identificadores de notificações pertencem ao dispositivo, não ao backup.
    try {
      await scheduleEnabledNotifications(prefs);
    } catch (error) {
      console.warn('Dados restaurados, mas não foi possível atualizar os lembretes.', error);
    }
    return data;
  }, [scheduleEnabledNotifications]);

  const clearAllData = useCallback(async () => {
    await Promise.all([projectWriteQueue.current, goalWriteQueue.current, tagWriteQueue.current]);
    return enqueueFinancialWrite(async () => {
    await Promise.all([
      NotificationService.cancelDailyReminder(),
      NotificationService.cancelExpenseReminder(),
      NotificationService.cancelCreditCardAlert(),
    ]);
    await AsyncStorage.multiRemove([
      STORAGE_KEYS.TRANSACTIONS,
      STORAGE_KEYS.ACCOUNTS,
      STORAGE_KEYS.MONTHLY_BUDGETS,
      STORAGE_KEYS.SHOW_PENDING,
      STORAGE_KEYS.TAGS,
      STORAGE_KEYS.ONBOARDING,
      STORAGE_KEYS.PROJECTS,
      STORAGE_KEYS.NOTIFICATION_PREFS,
      STORAGE_KEYS.GOALS,
      STORAGE_KEYS.HOME_LAYOUT,
      STORAGE_KEYS.TOTAIS_LAYOUT,
      STORAGE_KEYS.USER_SETTINGS,
      '@horizonte:project_journal',
      '@horizonte:goal_journal',
      '@horizonte:ledger_journal',
      '@horizonte:restore_journal',
      '@horizonte:statement_import',
      '@horizonte:receivables',
    ]);
    setTransactions(DEFAULT_TRANSACTIONS);
    setAccounts(DEFAULT_ACCOUNTS);
    setTags(DEFAULT_TAGS);
    setProjects([]);
    setGoals([]);
    setMonthlyBudgets({});
    setShowPendingState(true);
    setHasSeenOnboarding(false);
    setNotificationPreferences(DEFAULT_NOTIFICATION_PREFS);
    setHomeLayout([
      { id: 'balance', visible: true },
      { id: 'accounts', visible: true },
      { id: 'projects', visible: true },
      { id: 'goals', visible: true },
      { id: 'transactions', visible: true },
    ]);
    setTotaisLayout([
      { id: 'stats', visible: true },
      { id: 'category', visible: true },
      { id: 'period', visible: true },
    ]);
    setUserSettings(DEFAULT_USER_SETTINGS);
    });
  }, [enqueueFinancialWrite]);

  const setShowPending = useCallback(async (value: boolean) => {
    setShowPendingState(value);
    await AsyncStorage.setItem(STORAGE_KEYS.SHOW_PENDING, JSON.stringify(value));
  }, []);

  const enqueueTagWrite = useCallback(<T,>(operation: () => Promise<T>) => {
    const write = tagWriteQueue.current.then(operation);
    tagWriteQueue.current = write.then(() => undefined, () => undefined);
    return write;
  }, []);

  const addTag = useCallback((tag: Omit<Tag, 'id'>) => enqueueTagWrite(async () => {
    const newTag: Tag = { ...tag, id: `tag-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
    await saveTags([...tagsRef.current, newTag]);
    return newTag;
  }), [enqueueTagWrite, saveTags]);

  const updateTag = useCallback((updatedTag: Tag) => enqueueTagWrite(async () => {
    if (!tagsRef.current.some(tag => tag.id === updatedTag.id)) throw new Error('Categoria não encontrada.');
    await saveTags(tagsRef.current.map(tag => tag.id === updatedTag.id ? updatedTag : tag));
  }), [enqueueTagWrite, saveTags]);

  const deleteTag = useCallback((id: string) => enqueueTagWrite(async () => {
    if (!tagsRef.current.some(tag => tag.id === id)) throw new Error('Categoria não encontrada.');
    await saveTags(tagsRef.current.filter(tag => tag.id !== id));
  }), [enqueueTagWrite, saveTags]);

  const addTransaction = useCallback(
    (input: any) => enqueueFinancialWrite(async () => {
      const { notificationImportOverride, ...tx } = input;
      const accounts = accountsRef.current;
      const transactions = transactionsRef.current;
      if (tx.notificationImportId) {
        const imported = transactions.find(item => item.notificationImportId === tx.notificationImportId);
        if (imported) return imported;
        if (!notificationImportOverride && findPotentialPurchaseDuplicate(transactions, tx)) throw new PossiblePurchaseDuplicateError();
      }
      const newTransactions: Transaction[] = [];
      const targetAccount = accounts.find((a) => a.id === tx.accountId);
      const isCreditCard = targetAccount?.type === 'cartao_credito';
      const finalizedTxMethod = isCreditCard ? 'credito' : tx.paymentMethod || 'debito';


      if (isCreditCard && tx.totalInstallments && tx.totalInstallments > 1) {
        const parts = dayKey(tx.date).split('-').map(Number);
        const baseDate = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
        const installmentsCount = tx.totalInstallments;
        const totalCents = Math.round(tx.amount * 100);
        const installmentCents = Math.floor(totalCents / installmentsCount);
        const baseId = createRecordId();
        const cleanDescription = tx.description.replace(/\s\(\d+\/\d+\)$/, "");

        const firstInvoice = invoiceMonth({ ...tx, invoiceMonth: undefined }, targetAccount!);
        for (let i = 0; i < installmentsCount; i++) {
          const currentDate = addMonths(baseDate, i);
          newTransactions.push({
            ...tx,
            id: `${baseId}-${i}`,
            groupId: baseId,
            groupIndex: i,
            description: `${cleanDescription} (${i + 1}/${installmentsCount})`,
            amount: (installmentCents + (i < totalCents % installmentsCount ? 1 : 0)) / 100,
            installmentNumber: i + 1,
            invoiceMonth: shiftMonth(firstInvoice, i),
            purchaseDate: tx.date,
            date: currentDate.toISOString(),
            paid: false,
            paymentMethod: finalizedTxMethod,
            recurrence: 'unica',
          });
        }
      }
      else if (tx.recurrence !== 'unica') {
        const baseId = createRecordId();
        const parts = dayKey(tx.date).split('-').map(Number);
        let baseDate = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);

        if (tx.startNextMonth) {
          baseDate = addMonths(baseDate, 1);
        }

        if (tx.recurrence === 'dias_uteis') {
          while ([0, 6].includes(baseDate.getDay())) baseDate = addDays(baseDate, 1);
        }

        const maxRecurrences = tx.calculatedRecurrenceCount ?? 24;
        if (!Number.isInteger(maxRecurrences) || maxRecurrences < 1 || maxRecurrences > MAX_RECURRENCES) {
          throw new Error(`Use de 1 a ${MAX_RECURRENCES} repetições por lançamento.`);
        }

        let nextBusinessDay = new Date(baseDate);
        for (let i = 0; newTransactions.length < maxRecurrences; i++) {
          let effectiveDate: Date;

          switch (tx.recurrence) {
            case 'mensal':
              effectiveDate = addMonths(baseDate, i);
              break;
            case 'anual':
              effectiveDate = addYears(baseDate, i);
              break;
            case 'semanal':
              effectiveDate = addWeeks(baseDate, i);
              break;
            case 'diaria':
              effectiveDate = addDays(baseDate, i);
              break;
            case 'dias_uteis': {
              if (i > 0) {
                do { nextBusinessDay = addDays(nextBusinessDay, 1); }
                while ([0, 6].includes(nextBusinessDay.getDay()));
              }
              effectiveDate = new Date(nextBusinessDay);
              break;
            }
            case 'quinto_dia_util': {
              const targetMonthDate = addMonths(baseDate, i);
              const targetMonth = targetMonthDate.getMonth();
              const targetYear = targetMonthDate.getFullYear();
              let businessDaysCount = 0;
              let day = 1;
              while (businessDaysCount < 5) {
                const d = new Date(targetYear, targetMonth, day);
                const dayOfWeek = d.getDay();
                if (dayOfWeek !== 0 && dayOfWeek !== 6) businessDaysCount++;
                if (businessDaysCount < 5) day++;
              }
              effectiveDate = new Date(targetYear, targetMonth, day, 12, 0, 0);
              break;
            }
            default:
              effectiveDate = addMonths(baseDate, i);
          }

          if (dayKey(effectiveDate) < dayKey(tx.date)) continue;
          if (tx.recurrenceEndDate && dayKey(effectiveDate) > dayKey(tx.recurrenceEndDate)) break;
          const isFuture = dayKey(effectiveDate) > dayKey(new Date());

          const isPaid = isCreditCard ? false : (newTransactions.length === 0 ? (isFuture ? false : tx.paid) : false);

          newTransactions.push({
            ...tx,
            id: `${baseId}-${i}`,
            groupId: baseId,
            groupIndex: i,
            date: effectiveDate.toISOString(),
            paid: isPaid,
            paymentMethod: finalizedTxMethod,
          });
        }
      }
      else {

        const newTx: Transaction = {
          ...tx,
          id: createRecordId(),
          paymentMethod: finalizedTxMethod,
          paid: isCreditCard ? false : tx.paid,
        };
        newTransactions.push(newTx);
      }

      if (!newTransactions.length) throw new Error('Não há ocorrências no período selecionado.');
      const updated = [...newTransactions, ...transactions];
      if (cardWriteLock.current) throw new Error('Aguarde a gravação do pagamento.');
      const nextAccounts = calculateAccountBalances(accounts, updated);
      await commitLedger(updated, nextAccounts);
      transactionsRef.current = updated;
      setTransactions(updated);
      setAccounts(nextAccounts);
      return newTransactions[0];
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enqueueFinancialWrite, transactions, accounts, saveTransactions, syncBalances, notificationPreferences],
  );

  const deleteTransaction = useCallback(
    (id: string, mode: 'single' | 'future' | 'all' = 'single') => enqueueFinancialWrite(async () => {
      const accounts = accountsRef.current;
      const transactions = transactionsRef.current;
      const targetTx = transactions.find((t) => t.id === id);
      if (!targetTx) return;

      let idsToDelete = [id];
      const isPartOfFamily = targetTx.groupId || (/^\d+-\d+$/.test(id) && ((targetTx.totalInstallments || 1) > 1 || targetTx.recurrence !== 'unica'));

      if (isPartOfFamily && mode !== 'single') {
        const baseId = targetTx.groupId || id.split('-')[0];
        const familyTxs = transactions.filter(t => t.groupId === baseId || t.id.startsWith(`${baseId}-`));
        if (mode === 'all') {
          idsToDelete = familyTxs.map(t => t.id);
        } else if (mode === 'future') {
          const targetDateStr = dayKey(targetTx.date);
          idsToDelete = familyTxs.filter(t => dayKey(t.date) >= targetDateStr).map(t => t.id);
        }
      }

      if (transactions.some(t => idsToDelete.includes(t.id) && (t.cardPaymentId || t.settledByPaymentId))) throw new Error('Estorne o registro na tela Cartões antes de excluir.');
      const updated = transactions.filter((t) => !idsToDelete.includes(t.id));

      if (cardWriteLock.current) throw new Error('Aguarde a gravação do pagamento.');
      const nextAccounts = calculateAccountBalances(accounts, updated);
      await commitLedger(updated, nextAccounts);
      transactionsRef.current = updated;
      setTransactions(updated);
      setAccounts(nextAccounts);
    }),
    [enqueueFinancialWrite, transactions, accounts, saveTransactions, syncBalances],
  );

  const updateTransaction = useCallback(
    (updatedTx: Transaction, mode: 'single' | 'future' | 'all' = 'single') => enqueueFinancialWrite(async () => {
      const accounts = accountsRef.current;
      const transactions = transactionsRef.current;
      const oldTx = transactions.find((t) => t.id === updatedTx.id);
      if (!oldTx) return;
      if (oldTx.cardPaymentId || oldTx.settledByPaymentId) throw new Error('Estorne o registro na tela Cartões antes de editar.');

      let finalTransactions = [...transactions];
      const isPartOfFamily = oldTx.groupId || (/^\d+-\d+$/.test(oldTx.id) && (oldTx.totalInstallments || oldTx.recurrence !== 'unica'));

      if (isPartOfFamily && mode !== 'single') {
        const baseId = oldTx.groupId || oldTx.id.split('-')[0];
        const familyTxs = transactions.filter(t => t.groupId === baseId || t.id.startsWith(`${baseId}-`));
        const targetDateStr = dayKey(oldTx.date);
        const txsToMutate = mode === 'all' ? familyTxs : familyTxs.filter(t => dayKey(t.date) >= targetDateStr);

        if (txsToMutate.some(t => t.cardPaymentId || t.settledByPaymentId)) throw new Error('A família contém registros de pagamento. Estorne antes de editar.');
        const targetAccount = accounts.find(a => a.id === updatedTx.accountId);
        const isCreditCard = targetAccount?.type === 'cartao_credito';

        const parts = dayKey(updatedTx.date).split('-').map(Number);
        const newBaseDate = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
        const refIndex = oldTx.groupIndex || 0;

        const firstInvoice = isCreditCard
          ? (dayKey(updatedTx.date) === dayKey(oldTx.date) && updatedTx.accountId === oldTx.accountId
            ? invoiceMonth(oldTx, targetAccount!) : invoiceMonth({ ...updatedTx, invoiceMonth: undefined }, targetAccount!))
          : undefined;

        for (const mutantOld of txsToMutate) {
          const indexDiff = (mutantOld.groupIndex || 0) - refIndex;
          let currentDate = new Date(newBaseDate);

          if (isCreditCard && updatedTx.totalInstallments && updatedTx.totalInstallments > 1) {
             currentDate = addMonths(newBaseDate, indexDiff);
          } else {
             switch (updatedTx.recurrence) {
                case 'mensal':
                  currentDate = addMonths(newBaseDate, indexDiff);
                  break;
                case 'anual':
                  currentDate = addYears(newBaseDate, indexDiff);
                  break;
                case 'semanal':
                  currentDate = addWeeks(newBaseDate, indexDiff);
                  break;
                case 'diaria':
                  currentDate = addDays(newBaseDate, indexDiff);
                  break;
                case 'dias_uteis': {
                  let d = new Date(newBaseDate);
                  let added = 0;
                  const step = indexDiff > 0 ? 1 : -1;
                  const targetAdded = Math.abs(indexDiff);
                  while (added < targetAdded) {
                    d.setDate(d.getDate() + step);
                    const dayOfWeek = d.getDay();
                    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
                      added++;
                    }
                  }
                  currentDate = d;
                  break;
                }
                case 'quinto_dia_util': {
                  const targetMonthDate = addMonths(newBaseDate, indexDiff);
                  const targetMonth = targetMonthDate.getMonth();
                  const targetYear = targetMonthDate.getFullYear();
                  let businessDaysCount = 0;
                  let day = 1;
                  while (businessDaysCount < 5) {
                    const d = new Date(targetYear, targetMonth, day);
                    const dayOfWeek = d.getDay();
                    if (dayOfWeek !== 0 && dayOfWeek !== 6) businessDaysCount++;
                    if (businessDaysCount < 5) day++;
                  }
                  currentDate = new Date(targetYear, targetMonth, day, 12, 0, 0);
                  break;
                }
                default:
                  currentDate = addMonths(newBaseDate, indexDiff);
             }
          }

          let finalDescription = updatedTx.description;
          if (updatedTx.totalInstallments && updatedTx.totalInstallments > 1) {
             const cleanDesc = updatedTx.description.replace(/\s\(\d+\/\d+\)$/, "");
             finalDescription = `${cleanDesc} (${(mutantOld.groupIndex || 0) + 1}/${updatedTx.totalInstallments})`;
          }

          const mutantNew = { 
            ...mutantOld,
            ...updatedTx, 
            id: mutantOld.id, 
            groupId: mutantOld.groupId, 
            groupIndex: mutantOld.groupIndex, 
            paid: isCreditCard ? mutantOld.paid : (mutantOld.id === oldTx.id ? updatedTx.paid : mutantOld.paid),
            date: currentDate.toISOString(),
            invoiceMonth: isCreditCard && updatedTx.totalInstallments! > 1 ? shiftMonth(firstInvoice!, indexDiff) : undefined,
            purchaseDate: mutantOld.purchaseDate,
            description: finalDescription
          };
          finalTransactions = finalTransactions.map(t => t.id === mutantNew.id ? mutantNew : t);
        }
      } else {
        // Merge: preservar campos de família e metadados do oldTx que não vêm do formulário
        const targetAccount = accounts.find(a => a.id === (updatedTx.accountId || oldTx.accountId));
        const isCreditCard = targetAccount?.type === 'cartao_credito';
        // Vínculos enviados como undefined são remoções explícitas; campos ausentes são preservados.
        const cleanedUpdatedTx = Object.fromEntries(
          Object.entries(updatedTx).filter(([key, value]) =>
            value !== undefined || ['projectId', 'goalIds', 'targetAccountId', 'recurrenceStartDate', 'recurrenceEndDate'].includes(key)
          )
        );
        const mergedTx = {
          ...oldTx,
          ...cleanedUpdatedTx,
          invoiceMonth: isCreditCard
            ? (dayKey(updatedTx.date) !== dayKey(oldTx.date) || updatedTx.accountId !== oldTx.accountId
              ? invoiceMonth({ ...oldTx, ...updatedTx, invoiceMonth: undefined }, targetAccount!) : oldTx.invoiceMonth)
            : undefined,
          // Preservar metadados de família
          groupId: oldTx.groupId,
          groupIndex: oldTx.groupIndex,
          notificationId: (oldTx as any).notificationId,
          notifyRecurrence: oldTx.notifyRecurrence,
          // Para cartão de crédito, preservar o status paid original
          paid: isCreditCard ? oldTx.paid : updatedTx.paid,
        };
        finalTransactions = finalTransactions.map(t => t.id === mergedTx.id ? mergedTx : t);
      }

      if (cardWriteLock.current) throw new Error('Aguarde a gravação do pagamento.');
      const nextAccounts = calculateAccountBalances(accounts, finalTransactions);
      await commitLedger(finalTransactions, nextAccounts);
      transactionsRef.current = finalTransactions;
      setTransactions(finalTransactions);
      setAccounts(nextAccounts);
    }),
    [enqueueFinancialWrite, transactions, accounts, saveTransactions, syncBalances],
  );

  const getEffectiveBudget = useCallback(
    (year: number, month: number) => {
      const currentKey = `${year}-${String(month).padStart(2, '0')}`;
      if (monthlyBudgets[currentKey]) return monthlyBudgets[currentKey];

      const sortedKeys = Object.keys(monthlyBudgets).sort().reverse();
      for (const key of sortedKeys) {
        if (key < currentKey) return monthlyBudgets[key];
      }

      return 0;
    },
    [monthlyBudgets],
  );

  const totalBalance = financialIndex.totalBalance;

  const recordCardPayment = useCallback((request: CardPaymentRequest) => enqueueFinancialWrite(async () => {
    const accounts = accountsRef.current;
    if (cardWriteLock.current) throw new Error('Um pagamento já está sendo processado.');
    cardWriteLock.current = true;
    try {
      const next = prepareCardPayment(accounts, transactionsRef.current, request);
      const updatedAccounts = calculateAccountBalances(accounts, next);
      await commitLedger(next, updatedAccounts);
      transactionsRef.current = next;
      setTransactions(next); setAccounts(updatedAccounts);
    } finally { cardWriteLock.current = false; }
  }), [enqueueFinancialWrite, accounts]);
  const reverseCardPayment = useCallback((paymentId: string) => enqueueFinancialWrite(async () => {
    const accounts = accountsRef.current;
    if (cardWriteLock.current) throw new Error('Aguarde a gravação atual.');
    cardWriteLock.current = true;
    try {
      const next = reverseRecordedPayment(transactionsRef.current, paymentId);
      const updatedAccounts = calculateAccountBalances(accounts, next);
      await commitLedger(next, updatedAccounts);
      transactionsRef.current = next; setTransactions(next); setAccounts(updatedAccounts);
    } finally { cardWriteLock.current = false; }
  }), [enqueueFinancialWrite, accounts]);
  const payCreditCardInvoice = useCallback(async (creditCardId: string, sourceAccountId: string | null, targetMonth: number, targetYear: number, gerarLancamento = true, paymentDate = new Date()) => {
    await recordCardPayment({ cardId: creditCardId, sourceId: sourceAccountId, month: dayKey(new Date(targetYear, targetMonth, 1, 12)).slice(0,7), markOnly: !gerarLancamento, date: paymentDate });
  }, [recordCardPayment]);
  const anticipateCreditCardPayment = useCallback(async (creditCardId: string, sourceAccountId: string, amount: number, targetMonth: number, targetYear: number, paymentDate = new Date()) => {
    await recordCardPayment({ cardId: creditCardId, sourceId: sourceAccountId, month: dayKey(new Date(targetYear, targetMonth, 1, 12)).slice(0,7), amount, date: paymentDate });
  }, [recordCardPayment]);

  const deleteMultipleTransactions = useCallback(
    (txIds: string[], scope: 'invoice' | 'family' = 'invoice') => enqueueFinancialWrite(async () => {
      const accounts = accountsRef.current;
      const transactions = transactionsRef.current;
      if (transactions.some(t => txIds.includes(t.id) && (t.cardPaymentId || t.settledByPaymentId))) throw new Error('Esta seleção contém pagamentos vinculados. Preserve os registros para manter a conciliação.');
      let idsToRemove = new Set<string>();

      txIds.forEach((id) => {
        const targetTx = transactions.find((t) => t.id === id);
        if (!targetTx) return;

        idsToRemove.add(id);
        const isPartOfFamily = targetTx.groupId || (/^\d+-\d+$/.test(id) && (targetTx.totalInstallments || targetTx.recurrence !== 'unica'));

        if (scope === 'family' && isPartOfFamily) {
          const baseId = targetTx.groupId || id.split('-')[0];
          const familyTxs = transactions.filter(
            (t) => t.groupId === baseId || t.id.startsWith(`${baseId}-`)
          );
          familyTxs.forEach((t) => idsToRemove.add(t.id));
        }
      });


      if (transactions.some(t => idsToRemove.has(t.id) && (t.cardPaymentId || t.settledByPaymentId))) throw new Error('A família contém pagamentos vinculados.');
      const updated = transactions.filter((t) => !idsToRemove.has(t.id));

      await saveTransactions(updated);
      await syncBalances(updated, accounts);
    }),
    [enqueueFinancialWrite, transactions, accounts, saveTransactions, syncBalances],
  );

  const purgeAdjustments = useCallback(() => enqueueFinancialWrite(async () => {
      const accounts = accountsRef.current;
      const transactions = transactionsRef.current;
    const updatedTxs = transactions.filter((tx) => !tx.isAdjustment);
    await saveTransactions(updatedTxs);
    await syncBalances(updatedTxs, accounts);
  }), [enqueueFinancialWrite, transactions, accounts, saveTransactions, syncBalances]);

  const getProjectStats = useCallback((projectId: string) => {
    const stats = financialIndex.projects.get(projectId) || EMPTY_PROJECT;
    return { income: stats.income, spent: stats.spent, available: stats.available };
  }, [financialIndex]);
  const getProjectSpent = useCallback((projectId: string) => getProjectStats(projectId).spent, [getProjectStats]);
  const getGoalSavedAmount = useCallback((goalId: string) => financialIndex.goalAmounts.get(goalId) || 0, [financialIndex]);
  const getInvoicePendingForMonth = useCallback((creditCardId: string, targetMonth: number, targetYear: number) => {
    const month = dayKey(new Date(targetYear, targetMonth, 1, 12)).slice(0,7);
    return (financialIndex.cardIndex.invoices.get(creditCardId + ':' + month)?.pending || 0) / 100;
  }, [financialIndex]);
  const getInvoiceTotalForMonth = useCallback((creditCardId: string, targetMonth: number, targetYear: number) => {
    const card = financialIndex.accountById.get(creditCardId);
    return card ? getInvoiceTotal(card, transactions, targetMonth, targetYear) : 0;
  }, [financialIndex, transactions]);
  return {
    financialIndex,
    today,
    restoreBackup,
    notificationPreferences,
    toggleNotificationPreference,
    updateNotificationTime,
    transactions,
    accounts,
    projects,
    addProject,
    updateProject,
    deleteProject,
    getProjectSpent,
    getProjectStats,
    getInvoicePendingForMonth,
    getInvoiceTotalForMonth,
    goals,
    addGoal,
    updateGoal,
    deleteGoal,
    getGoalSavedAmount,
    tags,
    addTag,
    updateTag,
    deleteTag,
    monthlyBudgets,
    getEffectiveBudget,
    saveMonthlyBudget,
    showPending,
    setShowPending,
    hasSeenOnboarding,
    completeOnboarding,
    totalBalance,
    addTransaction,
    deleteTransaction,
    updateTransaction,
    addAccount,
    updateAccount,
    deleteAccount,
    setPrimaryAccount,
    syncBalances,
    purgeAdjustments,
    clearAllData,
    reverseCardPayment,
    payCreditCardInvoice,
    anticipateCreditCardPayment,
    deleteMultipleTransactions,
    homeLayout,
    updateHomeLayout,
    totaisLayout,
    updateTotaisLayout,


    calculateAvailableCash,
    calculateAvailableCashForMonth,
    getMonthBreakdown,

    userSettings,
    updateUserSettings,
    loading,
  };
}
