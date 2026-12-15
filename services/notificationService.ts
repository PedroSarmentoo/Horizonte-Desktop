import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Versões anteriores agendavam lembretes locais diários. O app não envia mais
// notificações; esta limpeza remove o que ficou agendado no aparelho.
const LEGACY_KEYS = [
  '@horizonte_daily_reminder_id',
  '@horizonte_expense_reminder_id',
  '@horizonte_credit_card_reminder_id',
  '@horizonte:notification_prefs',
];

export async function cancelLegacyReminders() {
  await Notifications.cancelAllScheduledNotificationsAsync();
  // Também apaga dados da antiga importação de compras por notificações.
  const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith('@horizonte:purchase_'));
  await AsyncStorage.multiRemove([...LEGACY_KEYS, ...keys]);
}
