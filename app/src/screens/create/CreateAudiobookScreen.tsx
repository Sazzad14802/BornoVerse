/**
 * CreateAudiobookScreen — step 1 of 3: audiobook details.
 *
 * Rules mirrored from the server (which enforces them):
 * - Every user creates private audiobooks for themselves.
 * - Verified publishers publish them later from one of their channels.
 * - A monthly generation quota applies per plan.
 */

import React, { useState } from 'react';
import { AppAlert } from '../../components/AppAlert';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader } from '../../components/AppHeader';
import { AppButton } from '../../components/AppButton';
import { BookCover } from '../../components/BookCover';
import { OfflineBanner } from '../../components/OfflineBanner';
import { StateView } from '../../components/StateView';
import { ChoiceCards, Field, FormCard, SelectField } from '../../components/Form';
import { audiobooksApi } from '../../api/audiobooks';
import { generationApi } from '../../api/generation';
import { errorMessage } from '../../api/client';
import { PickedFile } from '../../api/upload';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useNetwork } from '../../contexts/NetworkContext';
import { useResource } from '../../hooks/useResource';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { GENRES } from '../../constants/genres';
import { pickCoverImage } from '../../utils/pickers';
import { Colors, FontSizes, Radius, Spacing } from '../../theme';

export function CreateAudiobookScreen() {
  const { navigation, goToTab } = useAppNavigation();
  const { t, tx, isEnglish } = useLanguage();
  const { user } = useAuth();
  const { isOffline } = useNetwork();
  const setup = useResource(
    async () => (isOffline ? { quota: null } : { quota: await generationApi.quota() }),
    [user?.id, isOffline],
  );

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [description, setDescription] = useState('');
  const [language, setLanguage] = useState<'bn' | 'en'>('bn');
  const [genre, setGenre] = useState('');
  const [cover, setCover] = useState<PickedFile | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const quota = setup.data?.quota;
  const quotaFull = !!quota && quota.used >= quota.limit;

  const chooseCover = async () => {
    try {
      const picked = await pickCoverImage();
      if (picked) setCover(picked);
    } catch (error) {
      AppAlert.alert(tx('কভার', 'Cover'), errorMessage(error));
    }
  };

  const submit = async () => {
    if (!title.trim()) {
      setTitleError(tx('শিরোনাম দিন', 'Enter a title'));
      return;
    }
    if (quotaFull) {
      AppAlert.alert(
        tx('মাসিক কোটা শেষ', 'Monthly quota reached'),
        tx('এই মাসের অডিও তৈরির সীমা পূর্ণ। প্রিমিয়ামে সীমা বেশি।', 'You have used this month’s generations. Premium has a higher limit.'),
      );
      return;
    }
    setSubmitting(true);
    try {
      const book = await audiobooksApi.create({
        title: title.trim(),
        author: author.trim() || undefined,
        description: description.trim() || undefined,
        language,
        genre: genre || undefined,
        visibility: 'PRIVATE',
      });
      if (cover) {
        // A failed cover upload should not lose the created audiobook.
        await audiobooksApi.uploadCover(book.id, cover).catch((error) =>
          AppAlert.alert(tx('কভার আপলোড হয়নি', 'Cover not uploaded'), errorMessage(error)),
        );
      }
      setTitle('');
      setAuthor('');
      setDescription('');
      setCover(null);
      navigation.navigate('UploadSource', { audiobookId: book.id, title: book.title });
    } catch (error) {
      AppAlert.alert(tx('তৈরি করা যায়নি', 'Could not create'), errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  if (isOffline) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <AppHeader title={t('createTitle')} subtitle={tx('ধাপ ১/৩ · তথ্য', 'Step 1 of 3 · Details')} />
        <OfflineBanner onRecovered={setup.reload} />
        <StateView
          kind="empty"
          title={tx('আপনি অফলাইনে আছেন', 'You are offline')}
          message={tx('নতুন অডিওবুক তৈরি করতে ইন্টারনেট সংযোগ প্রয়োজন।', 'Connect to the internet to upload a PDF and generate a new audiobook.')}
          actionLabel={tx('ডাউনলোডে যান', 'Go to Downloads')}
          onAction={() => goToTab('LibraryTab')}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <AppHeader
        title={t('createTitle')}
        subtitle={tx('ধাপ ১/৩ · তথ্য', 'Step 1 of 3 · Details')}
      />

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {quota ? (
            <View style={styles.quotaCard}>
              <View style={styles.quotaHeader}>
                <Text style={styles.quotaPlan}>
                  {tx('এই মাসের অডিও তৈরি', 'Generations this month')} ·{' '}
                  {quota.plan === 'publisher' ? tx('প্রকাশক', 'Publisher') : quota.plan === 'premium' ? tx('প্রিমিয়াম', 'Premium') : tx('ফ্রি', 'Free')}
                </Text>
                <Text style={[styles.quotaCounter, quotaFull && styles.quotaFull]}>
                  {quota.used}/{quota.limit}
                </Text>
              </View>
              <View style={styles.quotaBarTrack}>
                <View style={[styles.quotaBarFill, { width: `${Math.min(100, quota.limit ? (quota.used / quota.limit) * 100 : 100)}%` }]} />
              </View>
            </View>
          ) : null}

          <FormCard>
            <View style={styles.coverRow}>
              <Pressable onPress={chooseCover} style={styles.coverPicker} accessibilityRole="button" accessibilityLabel={tx('কভার বেছে নিন', 'Choose cover')}>
                {cover ? (
                  <View>
                    <BookCover title={title || '?'} uri={cover.uri} size={84} />
                    <View style={styles.coverEdit}>
                      <Ionicons name="create-outline" size={14} color={Colors.textOnPrimary} />
                    </View>
                  </View>
                ) : (
                  <View style={styles.coverPlaceholder}>
                    <Ionicons name="image-outline" size={24} color={Colors.primary} />
                    <Text style={styles.coverLabel}>{tx('কভার যোগ', 'Add cover')}</Text>
                  </View>
                )}
              </Pressable>
              <View style={styles.flex}>
                <Field
                  label={t('inputBookTitle')}
                  required
                  value={title}
                  onChangeText={(value) => {
                    setTitle(value);
                    setTitleError(null);
                  }}
                  placeholder={t('inputBookTitlePlaceholder')}
                  maxLength={255}
                  error={titleError}
                />
              </View>
            </View>
            <Field label={tx('লেখক', 'Author')} value={author} onChangeText={setAuthor} placeholder={tx('লেখকের নাম', 'Author name')} maxLength={255} />
            <Field
              label={tx('বিবরণ', 'Description')}
              value={description}
              onChangeText={setDescription}
              placeholder={tx('সংক্ষিপ্ত বিবরণ…', 'Short description…')}
              multiline
              maxLength={2000}
            />
            <ChoiceCards
              label={tx('বর্ণনার ভাষা', 'Narration language')}
              value={language}
              onChange={setLanguage}
              options={[
                { value: 'bn', label: 'বাংলা', icon: 'language-outline', description: tx('বাংলা লেখা', 'Bangla text') },
                { value: 'en', label: 'English', icon: 'language-outline', description: tx('ইংরেজি লেখা', 'English text') },
              ]}
              hint={tx('PDF-এর লেখা যে ভাষায়, সেটি বেছে নিন।', 'Choose the language the PDF is written in.')}
            />
            <SelectField
              label={tx('ধরন', 'Genre')}
              placeholder={tx('ধরন বেছে নিন', 'Choose a genre')}
              value={genre}
              onChange={setGenre}
              options={[
                { value: '', label: tx('কোনোটিই নয়', 'None') },
                ...GENRES.map((g) => ({ value: g.key, label: isEnglish ? g.en : g.bn, icon: g.icon as any })),
              ]}
            />
          </FormCard>

          <Text style={styles.note}>
            {tx(
              'আপনার তৈরি অডিওবুক প্রাইভেট থাকে। যাচাইকৃত প্রকাশকরা চ্যানেল থেকে এটি প্রকাশ করতে পারেন।',
              'Audiobooks you create are private. Verified publishers can publish them from a channel.',
            )}
          </Text>

          <AppButton
            label={tx('পরবর্তী: ফাইল আপলোড', 'Next: upload file')}
            onPress={submit}
            isLoading={submitting}
            disabled={quotaFull}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.xl,
    gap: Spacing.md,
  },
  quotaCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    gap: Spacing.xs,
  },
  quotaHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  quotaPlan: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  quotaCounter: {
    fontSize: FontSizes.sm,
    fontWeight: '700',
    color: Colors.primary,
  },
  quotaFull: {
    color: Colors.error,
  },
  quotaBarTrack: {
    height: 6,
    backgroundColor: Colors.track,
    borderRadius: Radius.full,
    overflow: 'hidden',
  },
  quotaBarFill: {
    height: '100%',
    backgroundColor: Colors.brand,
    borderRadius: Radius.full,
  },
  coverRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    alignItems: 'flex-start',
  },
  coverPicker: {
    marginTop: 22,
  },
  coverPlaceholder: {
    width: 84,
    height: 84,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.primaryLight,
    backgroundColor: Colors.primarySurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverEdit: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Colors.primary,
    borderWidth: 2,
    borderColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverLabel: {
    marginTop: 4,
    fontSize: FontSizes.xs,
    fontWeight: '600',
    color: Colors.primary,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: FontSizes.xs + 1,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  note: {
    fontSize: FontSizes.sm,
    color: Colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: Spacing.md,
  },
});
