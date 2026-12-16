import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Account } from '@/constants/types';
import { formatCurrency } from '@/lib/utils';
import { ThemeColors } from '@/constants/theme';

interface AccountItemProps {
  account: Account;
  colors: ThemeColors;
  typeLabel: string;
  isPrimary: boolean;
  onEdit: (acc: Account) => void;
  onDelete: (acc: Account) => void;
  onSetPrimary: (id: string) => void;
}

// eslint-disable-next-line react/display-name
export const AccountItem = React.memo(({ 
  account, 
  colors, 
  typeLabel, 
  isPrimary, 
  onEdit, 
  onDelete, 
  onSetPrimary 
}: AccountItemProps) => {
  const canBePrimary = account.type !== 'cartao_credito';

  return (
    <View
      style={[
        styles.accountCard,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      <View style={[styles.accent, { backgroundColor: account.color }]} />
      <View
        style={[
          styles.iconWrap,
          { backgroundColor: account.color + '20' },
        ]}
      >
        <Ionicons
          name={account.icon as any}
          size={22}
          color={account.color}
        />
      </View>
      <View style={styles.accountInfo}>
        <View style={styles.nameRow}>
          <Text
            style={[styles.accountName, { color: colors.foreground }]}
          >
            {account.name}
          </Text>
          {canBePrimary && isPrimary && (
            <View style={[styles.badge, { backgroundColor: colors.primary + '22' }]}>
              <Text style={[styles.badgeText, { color: colors.primary }]}>Principal</Text>
            </View>
          )}
        </View>
        <Text
          style={[
            styles.accountType,
            { color: colors.mutedForeground },
          ]}
        >
          {typeLabel}
        </Text>
      </View>
      <View style={styles.accountRight}>
        {account.type === 'cartao_credito' ? (
          <Text
            style={[
              styles.accountBalance,
              { color: colors.mutedForeground },
            ]}
          >
            Cartão
          </Text>
        ) : (
          <Text
            style={[
              styles.accountBalance,
              {
                color:
                  account.balance < 0
                    ? colors.destructive
                    : colors.foreground,
              },
            ]}
          >
            {formatCurrency(account.balance)}
          </Text>
        )}

        <View style={styles.accountActions}>
          {canBePrimary && !isPrimary && (
            <TouchableOpacity
              onPress={() => onSetPrimary(account.id)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole='button'
              accessibilityLabel={`Definir ${account.name} como conta principal`}
            >
              <Ionicons
                name='star-outline'
                size={18}
                color={colors.primary}
              />
            </TouchableOpacity>
          )}
          {canBePrimary && isPrimary && (
            <Ionicons
              name='star'
              size={18}
              color={colors.primary}
            />
          )}
          <TouchableOpacity
            onPress={() => onEdit(account)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole='button'
            accessibilityLabel={`Editar ${account.name}`}
          >
            <Ionicons
              name='pencil-outline'
              size={18}
              color={colors.mutedForeground}
            />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => onDelete(account)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole='button'
            accessibilityLabel={`Excluir ${account.name}`}
          >
            <Ionicons
              name='trash-outline'
              size={18}
              color={colors.destructive}
            />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  accountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    paddingRight: 14,
    gap: 12,
  },
  accent: { width: 4, alignSelf: 'stretch' },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 14,
  },
  accountInfo: { flex: 1, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  accountName: { fontSize: 15, fontWeight: '600' },
  accountType: { fontSize: 12 },
  accountRight: { alignItems: 'flex-end', gap: 6 },
  accountBalance: { fontSize: 16, fontWeight: '700' },
  accountActions: { flexDirection: 'row', gap: 16, alignItems: 'center' },
});
