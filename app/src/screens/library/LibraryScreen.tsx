/**
 * LibraryScreen — the user's own collections in five tabs: saved audiobooks,
 * channels they follow (with the notification bell), playlists, offline
 * downloads, and audiobooks they created.
 */

import React, { useEffect, useState } from 'react';
import { AppAlert } from '../../components/AppAlert';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '../../components/AppHeader';
import { AudiobookCard } from '../../components/AudiobookCard';
import { OfflineBanner } from '../../components/OfflineBanner';
import { TabStrip } from '../../components/TabStrip';
import { StateView } from '../../components/StateView';
import { ModalBottomSheet } from '../../components/ModalBottomSheet';
import { AppButton } from '../../components/AppButton';
import { libraryApi, playlistsApi } from '../../api/library';
import { ChannelSummary, socialApi } from '../../api/social';
import { ChannelRow } from '../../components/ChannelRow';
import { audiobooksApi } from '../../api/audiobooks';
import { errorMessage } from '../../api/client';
import { offline } from '../../storage/offline';
import { usePlayer } from '../../contexts/PlayerContext';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { useNetwork } from '../../contexts/NetworkContext';
import { useResource } from '../../hooks/useResource';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { Audiobook } from '../../types/audiobook';
import { Playlist } from '../../types/domain';
import { Colors, FontSizes, Radius, Spacing } from '../../theme';

type Tab = 'saved' | 'following' | 'playlists' | 'downloads' | 'mine';

export function LibraryScreen() {
  const { navigation, goToTab } = useAppNavigation();
  const { loadAudiobook, loadOffline } = usePlayer();
  const { user } = useAuth();
  const { t, tx } = useLanguage();
  const { isOffline, checkConnection } = useNetwork();
  const [tab, setTab] = useState<Tab>(isOffline ? 'downloads' : 'saved');
  const [playlistSheet, setPlaylistSheet] = useState(false);
  const [playlistName, setPlaylistName] = useState('');
  const [creating, setCreating] = useState(false);

  // When going offline, jump straight to Downloads so the user sees playable books immediately.
  useEffect(() => {
    if (isOffline) setTab('downloads');
  }, [isOffline]);

  const library = useResource(async () => {
    const downloads = user ? await offline.list(user.id).catch(() => []) : [];
    if (isOffline) {
      return { saved: [] as Audiobook[], following: [] as ChannelSummary[], playlists: [] as Playlist[], downloads, mine: [] as Audiobook[] };
    }
    const [saved, following, playlists, mine] = await Promise.all([
      libraryApi.list().then((r) => r.items.map((i) => i.audiobook)).catch(() => [] as Audiobook[]),
      socialApi
        .channels()
        .then((all) => all.filter((c) => c.following))
        .catch(() => [] as ChannelSummary[]),
      playlistsApi.list().catch(() => [] as Playlist[]),
      audiobooksApi.listMine().then((r) => r.items).catch(() => [] as Audiobook[]),
    ]);
    return { saved, following, playlists, downloads, mine };
  }, [user?.id, isOffline]);

  const data = library.data;

  const openBook = (book: Audiobook) => navigation.navigate('Player', { audiobookId: book.id });

  const play = async (book: Audiobook, fromDownload = false) => {
    try {
      if (fromDownload && user) await loadOffline(book, await offline.open(book.id, user.id, { skipOnlineCheck: isOffline }));
      else await loadAudiobook(book);
      navigation.navigate('Player', { audiobookId: book.id });
    } catch (error) {
      AppAlert.alert(tx('চালানো যায়নি', 'Could not play'), errorMessage(error));
    }
  };

  const createPlaylist = async () => {
    const name = playlistName.trim();
    if (!name) return;
    setCreating(true);
    try {
      const created = await playlistsApi.create(name);
      library.setData((current) => ({ ...current!, playlists: [...current!.playlists, created] }));
      setPlaylistName('');
      setPlaylistSheet(false);
    } catch (error) {
      AppAlert.alert(tx('প্লেলিস্ট', 'Playlist'), errorMessage(error));
    } finally {
      setCreating(false);
    }
  };

  const statusMeta = (book: Audiobook) => {
    switch (book.status) {
      case 'COMPLETED':
        return book.visibility === 'PUBLIC' ? tx('প্রকাশিত', 'Published') : tx('প্রস্তুত · প্রাইভেট', 'Ready · Private');
      case 'FAILED':
        return tx('ব্যর্থ — আবার চেষ্টা করুন', 'Failed — tap to retry');
      case 'PROCESSING':
        return tx('তৈরি হচ্ছে…', 'Generating…');
      default:
        return book.source_file_url ? tx('কিউতে আছে', 'Queued') : tx('ফাইল আপলোড বাকি', 'Upload pending');
    }
  };

  const empty = {
    saved: {
      title: tx('কোনো ফেভারিট নেই', 'No favourites yet'),
      message: tx('প্লেয়ারে হার্ট চাপলে অডিওবুকটি এখানে দেখা যাবে।', 'Tap the heart in the player to keep a book here.'),
      action: tx('অডিওবুক খুঁজুন', 'Browse audiobooks'),
      onAction: () => goToTab('ExploreTab', { screen: 'Explore' }),
    },
    following: {
      title: tx('কোনো চ্যানেল ফলো করছেন না', 'Not following any channels'),
      message: tx('চ্যানেল ফলো করলে তাদের নতুন অডিওবুক হোমে দেখবেন।', 'Follow channels to see their new audiobooks on Home.'),
      action: tx('চ্যানেল খুঁজুন', 'Find channels'),
      onAction: () => goToTab('ExploreTab', { screen: 'Explore' }),
    },
    playlists: {
      title: tx('কোনো প্লেলিস্ট নেই', 'No playlists yet'),
      message: tx('নিজের মতো করে অডিওবুক সাজিয়ে রাখুন।', 'Group audiobooks your own way.'),
      action: tx('প্লেলিস্ট তৈরি করুন', 'Create a playlist'),
      onAction: () => setPlaylistSheet(true),
    },
    downloads: {
      title: tx('কোনো ডাউনলোড নেই', 'No downloads'),
      message: tx('প্রিমিয়াম সদস্যরা অডিওবুক ডাউনলোড করে অফলাইনে শুনতে পারেন।', 'Premium members can download audiobooks to listen offline.'),
      action: undefined,
      onAction: undefined,
    },
    mine: {
      title: tx('আপনি এখনো কিছু তৈরি করেননি', 'You have not created anything yet'),
      message: tx('PDF আপলোড করে নিজের অডিওবুক তৈরি করুন।', 'Upload a PDF to create your own audiobook.'),
      action: tx('অডিওবুক তৈরি করুন', 'Create an audiobook'),
      onAction: () => goToTab('CreateTab', { screen: 'CreateAudiobook' }),
    },
  }[tab];

  const books: Audiobook[] = data ? (tab === 'saved' ? data.saved : tab === 'downloads' ? data.downloads : tab === 'mine' ? data.mine : []) : [];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <AppHeader
        title={t('tabLibrary')}
        subtitle={tx('আপনার সংগ্রহ', 'Your collection')}
        rightActionText={tab === 'playlists' && !isOffline ? tx('+ নতুন', '+ New') : undefined}
        onRightAction={tab === 'playlists' && !isOffline ? () => setPlaylistSheet(true) : undefined}
      />

      {isOffline ? <OfflineBanner onRecovered={library.reload} /> : null}

      <View style={styles.tabs}>
        <TabStrip<Tab>
          value={tab}
          onChange={setTab}
          items={[
            { value: 'saved', icon: 'heart-outline', label: tx('ফেভারিট', 'Favourites'), count: data?.saved.length },
            { value: 'following', icon: 'people-outline', label: tx('ফলো', 'Following'), count: data?.following.length },
            { value: 'playlists', icon: 'albums-outline', label: tx('প্লেলিস্ট', 'Playlists'), count: data?.playlists.length },
            { value: 'downloads', icon: 'download-outline', label: tx('ডাউনলোড', 'Downloads'), count: data?.downloads.length },
            { value: 'mine', icon: 'mic-outline', label: tx('আমার তৈরি', 'Created'), count: data?.mine.length },
          ]}
        />
      </View>

      {library.isLoading ? (
        <StateView kind="loading" />
      ) : isOffline && tab !== 'downloads' ? (
        <StateView
          kind="empty"
          title={tx('আপনি অফলাইনে আছেন', 'You are offline')}
          message={tx('ইন্টারনেট ছাড়া শুধু ডাউনলোড করা অডিওবুক শোনা যাবে।', 'Only downloaded audiobooks are available without an internet connection.')}
          actionLabel={tx('ডাউনলোডে যান', 'Go to Downloads')}
          onAction={() => setTab('downloads')}
        />
      ) : library.error && !data ? (
        <StateView kind="error" message={library.error} actionLabel={tx('আবার চেষ্টা', 'Retry')} onAction={library.reload} />
      ) : tab === 'following' ? (
        <FlatList<ChannelSummary>
          data={data?.following ?? []}
          keyExtractor={(c) => c.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={library.isRefreshing} onRefresh={library.refresh} tintColor={Colors.primary} />}
          ListEmptyComponent={
            <StateView kind="empty" title={empty.title} message={empty.message} actionLabel={empty.action} onAction={empty.onAction} />
          }
          renderItem={({ item, index }) => (
            <ChannelRow
              channel={item}
              last={index === (data?.following.length ?? 0) - 1}
              onPress={() => navigation.navigate('ChannelProfile', { channelId: item.id })}
              onChange={(next) =>
                library.setData((current) => ({
                  ...current!,
                  following: next.following
                    ? current!.following.map((c) => (c.id === next.id ? next : c))
                    : current!.following.filter((c) => c.id !== next.id),
                }))
              }
            />
          )}
        />
      ) : tab === 'playlists' ? (
        <FlatList<Playlist>
          data={data?.playlists ?? []}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={library.isRefreshing} onRefresh={library.refresh} tintColor={Colors.primary} />}
          ListEmptyComponent={
            <StateView kind="empty" title={empty.title} message={empty.message} actionLabel={empty.action} onAction={empty.onAction} />
          }
          renderItem={({ item }) => (
            <Pressable
              style={({ pressed }) => [styles.playlistRow, pressed && styles.pressed]}
              onPress={() => navigation.navigate('PlaylistDetails', { playlistId: item.id, name: item.name })}
            >
              <View style={styles.playlistIcon}>
                <Ionicons name="musical-notes-outline" size={22} color={Colors.tintBlueText} />
              </View>
              <Text style={styles.playlistName} numberOfLines={1}>
                {item.name}
              </Text>
              <Ionicons name="chevron-forward" size={20} color={Colors.textMuted} />
            </Pressable>
          )}
        />
      ) : (
        <FlatList<Audiobook>
          data={books}
          keyExtractor={(b) => b.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={library.isRefreshing} onRefresh={library.refresh} tintColor={Colors.primary} />}
          ListEmptyComponent={
            <StateView kind="empty" title={empty.title} message={empty.message} actionLabel={empty.action} onAction={empty.onAction} />
          }
          renderItem={({ item }) =>
            tab === 'mine' ? (
              <AudiobookCard
                audiobook={item}
                meta={statusMeta(item)}
                onPress={() =>
                  item.status === 'COMPLETED' || !item.source_file_url
                    ? openBook(item)
                    : navigation.navigate('GenerationStatus', { audiobookId: item.id })
                }
                onPlayPress={() => play(item)}
              />
            ) : (
              <AudiobookCard
                audiobook={item}
                meta={tab === 'downloads' ? tx('অফলাইনে উপলব্ধ', 'Available offline') : undefined}
                onPress={() => (tab === 'downloads' ? play(item, true) : openBook(item))}
                onPlayPress={() => play(item, tab === 'downloads')}
              />
            )
          }
        />
      )}

      <ModalBottomSheet visible={playlistSheet} onClose={() => setPlaylistSheet(false)}>
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{tx('নতুন প্লেলিস্ট', 'New playlist')}</Text>
          <TextInput
            style={styles.input}
            value={playlistName}
            onChangeText={setPlaylistName}
            placeholder={tx('প্লেলিস্টের নাম', 'Playlist name')}
            placeholderTextColor={Colors.textMuted}
            maxLength={150}
            autoFocus
          />
          <AppButton label={tx('তৈরি করুন', 'Create')} onPress={createPlaylist} isLoading={creating} disabled={!playlistName.trim()} />
        </View>
      </ModalBottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  tabs: {
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.xs,
  },
  list: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.xl,
    flexGrow: 1,
  },
  playlistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    paddingHorizontal: Spacing.md,
  },
  pressed: {
    opacity: 0.7,
  },
  playlistIcon: {
    width: 52,
    height: 52,
    borderRadius: Radius.md,
    backgroundColor: Colors.tintBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playlistName: {
    flex: 1,
    fontSize: FontSizes.base,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  sheet: {
    gap: Spacing.md,
  },
  sheetTitle: {
    fontSize: FontSizes.lg,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  input: {
    height: 48,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    fontSize: FontSizes.base,
    color: Colors.textPrimary,
  },
});
