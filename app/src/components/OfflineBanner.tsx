/**
 * Compact YouTube-style offline status banner with a one-tap Retry pill.
 */

import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../contexts/LanguageContext';
import { useNetwork } from '../contexts/NetworkContext';
import { Colors, FontSizes, Radius, Spacing } from '../theme';

interface OfflineBannerProps {
  onRecovered?: () => void;
}

export function OfflineBanner({ onRecovered }: OfflineBannerProps) {
  const { tx } = useLanguage();
  const { isChecking, checkConnection } = useNetwork();

  const handleRetry = async () => {
    const online = await checkConnection();
    if (online) onRecovered?.();
  };

  return (
    <View style={styles.bar}>
      <View style={styles.left}>
        <Ionicons name="cloud-offline-outline" size={18} color={Colors.textPrimary} />
        <Text style={styles.text} numberOfLines={1}>
          {tx('আপনি অফলাইনে আছেন', 'You are offline')}
        </Text>
      </View>
      <Pressable style={styles.retry} onPress={handleRetry} disabled={isChecking} accessibilityRole="button">
        {isChecking ? (
          <ActivityIndicator size="small" color={Colors.primary} />
        ) : (
          <Text style={styles.retryText}>{tx('আবার চেষ্টা', 'Retry')}</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: Spacing.md,
    marginTop: Spacing.xs,
    marginBottom: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  text: {
    fontSize: FontSizes.sm,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  retry: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.primarySurface,
    minWidth: 68,
    alignItems: 'center',
  },
  retryText: {
    fontSize: FontSizes.xs,
    fontWeight: '700',
    color: Colors.primary,
  },
});
