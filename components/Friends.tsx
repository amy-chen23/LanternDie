import { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Check from 'lucide-react-native/icons/check';
import X from 'lucide-react-native/icons/x';
import UsersRound from 'lucide-react-native/icons/users-round';
import { Text } from '../lib/typography';
import { ProfileLink } from './ProfileLink';
import { FriendshipRefreshContext, type FriendshipState } from '../hooks/useFriendships';
import { acceptFriendRequest, loadFriendship, removeFriendRequest, sendFriendRequest,
  type FriendEntry, type Friendship } from '../lib/friends';

type Action = 'send' | 'accept' | 'remove';
type FriendsTab = 'friends' | 'requests' | 'sent';

function ActionButton({ label, busy, onPress, secondary = false }: {
  label: string; busy: boolean; onPress: () => void; secondary?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={onPress}
    style={({ pressed }) => [styles.button, !secondary && styles.primaryButton, (pressed || busy) && styles.dim]}>
    <Text style={[styles.buttonText, !secondary && styles.primaryText]}>{label}</Text>
  </Pressable>;
}

function FriendButtons({ relationship, userId, name, busy, onAction }: {
  relationship: Friendship | null; userId: string; name: string; busy: boolean; onAction: (action: Action) => void;
}) {
  const [managing, setManaging] = useState(false);
  if (!relationship) return <View style={styles.profileAction}>
    <ActionButton label="Add friend" busy={busy} onPress={() => onAction('send')} />
    <Text style={styles.hint}>{name} will need to accept your request.</Text>
  </View>;
  if (relationship.status === 'accepted') return <View style={styles.profileAction}>
    <View style={styles.status}><Check color="#26734D" size={18} /><Text style={styles.statusText}>You're friends</Text></View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: managing }} disabled={busy}
      onPress={() => setManaging(value => !value)} style={[styles.textButton, styles.centeredButton]}>
      <Text style={styles.link}>{managing ? 'Done' : 'Manage friendship'}</Text>
    </Pressable>
    {managing ? <ActionButton label="Remove friend" busy={busy} secondary onPress={() => onAction('remove')} /> : null}
  </View>;
  if (relationship.requester_id === userId) return <View style={styles.profileAction}>
    <View style={styles.status}><Check color="#696969" size={18} /><Text style={styles.pendingText}>Request sent</Text></View>
    <Text style={styles.hint}>Waiting for {name} to accept.</Text>
    <ActionButton label="Cancel request" busy={busy} secondary onPress={() => onAction('remove')} />
  </View>;
  return <View style={styles.profileAction}>
    <Text style={styles.requestTitle}>{name} sent you a friend request</Text>
    <View style={styles.actions}>
      <ActionButton label="Accept request" busy={busy} onPress={() => onAction('accept')} />
      <ActionButton label="Decline request" busy={busy} secondary onPress={() => onAction('remove')} />
    </View>
  </View>;
}

export function FriendRequestButton({ userId, otherId, otherName = 'This member' }: {
  userId: string; otherId: string; otherName?: string;
}) {
  const refreshFriends = useContext(FriendshipRefreshContext);
  const [relationship, setRelationship] = useState<Friendship | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const locked = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    const request = ++generation.current;
    setLoading(true);
    setError('');
    loadFriendship(userId, otherId).then(value => {
      if (generation.current === request) setRelationship(value);
    }).catch(() => {
      if (generation.current === request) setError('Could not load friendship status. Try again.');
    }).finally(() => { if (generation.current === request) setLoading(false); });
    return () => { generation.current++; };
  }, [userId, otherId, attempt]);

  async function act(action: Action) {
    if (locked.current) return;
    locked.current = true;
    const request = generation.current;
    setBusy(true);
    setError('');
    try {
      if (action === 'send') await sendFriendRequest(userId, otherId);
      else if (relationship && action === 'accept') await acceptFriendRequest(relationship.id);
      else if (relationship) await removeFriendRequest(relationship.id);
      await refreshFriends();
      const next = await loadFriendship(userId, otherId);
      if (generation.current === request) setRelationship(next);
    } catch {
      if (generation.current === request) setError('Could not update friendship. Retry to check its latest status.');
    } finally {
      locked.current = false;
      if (generation.current === request) setBusy(false);
    }
  }
  if (userId === otherId) return null;
  return <View style={styles.profileAction}>
    {loading ? <ActivityIndicator accessibilityLabel="Loading friendship status" color="#F72D33" />
      : !error ? <FriendButtons key={relationship?.id ?? 'none'} relationship={relationship} userId={userId}
        name={otherName} busy={busy} onAction={action => void act(action)} /> : null}
    {busy ? <ActivityIndicator accessibilityLabel="Updating friendship" color="#F72D33" /> : null}
    {error ? <>
      <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      <ActionButton label="Retry friendship status" busy={busy} secondary onPress={() => setAttempt(value => value + 1)} />
    </> : null}
  </View>;
}

function FriendIdentity({ row, onNavigate }: { row: FriendEntry; onNavigate?: () => void }) {
  return <ProfileLink member={row.member} onNavigate={onNavigate} style={styles.identity}>
    {row.member.author_photo_url ? <Image source={{ uri: row.member.author_photo_url }}
      accessibilityLabel={`${row.member.author_name}'s profile photo`} style={styles.avatar} />
      : <View style={[styles.avatar, styles.avatarFallback]}><Text style={styles.avatarLetter}>{row.member.author_name.slice(0, 1).toUpperCase()}</Text></View>}
    <View style={styles.identityCopy}><Text style={styles.name}>{row.member.author_name}</Text><Text style={styles.hint}>View profile</Text></View>
  </ProfileLink>;
}

export function ProfileFriends({ state, signedIn, onFindPeople }: {
  state: FriendshipState; signedIn: boolean; onFindPeople: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<FriendsTab>('friends');
  const [managing, setManaging] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState('');
  const { friends, incoming, sent, loaded, error, busyId, refresh, respond } = state;
  const close = () => { if (!busyId) setOpen(false); };
  useEffect(() => {
    if (!open || Platform.OS !== 'web') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); if (!busyId) setOpen(false); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busyId]);

  async function reload() {
    if (refreshing) return;
    setRefreshing(true);
    try { await refresh(); } finally { setRefreshing(false); }
  }
  function show(next: FriendsTab) {
    setNotice('');
    setTab(next);
    setManaging(null);
    setOpen(true);
    void reload();
  }
  const tabs: { id: FriendsTab; title: string; count: number; label: string }[] = [
    { id: 'friends', title: 'Friends', count: friends.length, label: `View friends, ${friends.length} ${friends.length === 1 ? 'friend' : 'friends'}` },
    { id: 'requests', title: 'Requests', count: incoming.length, label: `View friend requests, ${incoming.length} ${incoming.length === 1 ? 'request' : 'requests'}` },
    { id: 'sent', title: 'Sent', count: sent.length, label: `View sent requests, ${sent.length} ${sent.length === 1 ? 'request' : 'requests'}` },
  ];
  const displayed = tab === 'friends' ? friends : tab === 'requests' ? incoming : sent;
  async function respondTo(row: FriendEntry, accept: boolean) {
    setNotice('');
    const previousTab = tab;
    if (await respond(row, accept)) setNotice(accept ? `${row.member.author_name} was added to your friends.`
      : previousTab === 'sent' ? `Request to ${row.member.author_name} canceled.`
      : previousTab === 'requests' ? `Request from ${row.member.author_name} declined.` : `${row.member.author_name} was removed from your friends.`);
  }

  return <View style={styles.overview}>
    <Text style={styles.overviewTitle}>Friends</Text>
    {!signedIn ? <Text style={styles.hint}>Sign in to add friends and receive requests.</Text> : !loaded ?
      <Pressable accessibilityRole="button" accessibilityLabel={error ? 'Retry loading friends' : 'Loading friends'}
        disabled={!error} onPress={() => void reload()} style={styles.textButton}>
        <Text style={styles.link}>{error ? 'Retry loading friends' : 'Loading friends…'}</Text>
      </Pressable> : <View style={styles.summary}>
      {tabs.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.label}
        accessibilityState={{ expanded: open && tab === item.id }} onPress={() => show(item.id)}
        style={({ pressed }) => [styles.summaryButton, item.id === 'requests' && item.count > 0 && styles.requestHighlight, pressed && styles.dim]}>
        <Text style={styles.summaryCount}>{item.count}</Text><Text style={styles.summaryLabel}>{item.title}</Text>
      </Pressable>)}
    </View>}
    {loaded && signedIn ? <Text style={styles.hint}>{incoming.length ? `${incoming.length} friend ${incoming.length === 1 ? 'request is' : 'requests are'} waiting for your response.`
      : 'Open a member’s profile in Explore to add a friend.'}</Text> : null}
    {error && !open ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {open ? <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View accessibilityRole="dialog" accessibilityLabel="Friends and requests" accessibilityViewIsModal style={styles.dialog}>
          <View style={styles.dialogHeader}>
            <View style={styles.identityCopy}><Text accessibilityRole="header" style={styles.heading}>Friends & requests</Text>
              <Text style={styles.hint}>View friends and manage invitations.</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close friends list" disabled={Boolean(busyId)} onPress={close} style={styles.iconButton}><X color="#696969" size={23} /></Pressable>
          </View>
          <View style={styles.tabs}>
            {tabs.map(item => <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.title}
              aria-selected={tab === item.id} onPress={() => { setTab(item.id); setManaging(null); setNotice(''); }}
              style={[styles.tab, tab === item.id && styles.selectedTab]}>
              <Text style={[styles.tabText, tab === item.id && styles.selectedText]}>{item.title} ({item.count})</Text>
            </Pressable>)}
          </View>
          <ScrollView contentContainerStyle={styles.friendList}>
            <Pressable accessibilityRole="button" accessibilityLabel="Refresh friends" disabled={refreshing || Boolean(busyId)} onPress={() => void reload()} style={styles.textButton}>
              <Text style={styles.link}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
            </Pressable>
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {notice ? <Text accessibilityLiveRegion="polite" style={styles.statusText}>{notice}</Text> : null}
            {!displayed.length ? <View style={styles.emptyFriends}>
              <UsersRound size={32} color="#F72D33" />
              <Text style={styles.emptyTitle}>{tab === 'friends' ? 'No friends yet' : tab === 'requests' ? 'No new requests' : 'No pending sent requests'}</Text>
              <Text style={styles.emptyCopy}>{tab === 'friends' ? 'Find someone in Explore, open their profile, and choose Add friend.'
                : tab === 'requests' ? 'When someone adds you, accept or decline their request here.' : 'Requests you send appear here until they’re accepted.'}</Text>
              {tab !== 'requests' ? <ActionButton label="Find people in Explore" busy={false} onPress={() => { setOpen(false); onFindPeople(); }} /> : null}
            </View> : displayed.map(row => <View key={row.id} testID={tab === 'friends' ? `friend-${row.member.user_id}` : `friend-request-${row.id}`} style={styles.friendCard}>
              <View style={styles.friendRow}>
                <FriendIdentity row={row} onNavigate={() => setOpen(false)} />
                {tab === 'friends' ? <Pressable accessibilityRole="button" accessibilityLabel={`Manage friendship with ${row.member.author_name}`}
                  accessibilityState={{ expanded: managing === row.id }} disabled={Boolean(busyId)}
                  onPress={() => setManaging(value => value === row.id ? null : row.id)} style={styles.textButton}><Text style={styles.link}>{managing === row.id ? 'Done' : 'Manage'}</Text></Pressable> : null}
              </View>
              {tab === 'requests' ? <>
                <Text style={styles.hint}>Sent you a friend request</Text>
                <View style={styles.actions}>
                  <ActionButton label="Accept request" busy={Boolean(busyId)} onPress={() => void respondTo(row, true)} />
                  <ActionButton label="Decline request" busy={Boolean(busyId)} secondary onPress={() => void respondTo(row, false)} />
                </View>
              </> : tab === 'sent' ? <>
                <Text style={styles.hint}>Waiting for {row.member.author_name} to accept.</Text>
                <ActionButton label="Cancel request" busy={Boolean(busyId)} secondary onPress={() => void respondTo(row, false)} />
              </> : managing === row.id ? <ActionButton label="Remove friend" busy={Boolean(busyId)} secondary onPress={() => void respondTo(row, false)} /> : null}
            </View>)}
          </ScrollView>
        </View>
      </View>
    </Modal> : null}
  </View>;
}

const styles = StyleSheet.create({
  overview: { width: '100%', maxWidth: 420, alignItems: 'center', gap: 12, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#E2E2E2' },
  overviewTitle: { color: '#111111', fontSize: 15, fontWeight: '700' },
  summary: { width: '100%', flexDirection: 'row', gap: 8 },
  summaryButton: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 72, borderRadius: 12, backgroundColor: '#F5F5F5', padding: 8 },
  requestHighlight: { backgroundColor: '#FDE8E9' },
  summaryCount: { fontSize: 22, fontWeight: '700', color: '#111111' },
  summaryLabel: { fontSize: 12, color: '#696969', fontWeight: '600' },
  profileAction: { width: '100%', maxWidth: 360, alignSelf: 'center', alignItems: 'center', gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  button: { minHeight: 44, paddingHorizontal: 18, paddingVertical: 10, borderWidth: 1, borderColor: '#E2E2E2', borderRadius: 10, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFFFF' },
  primaryButton: { borderColor: '#F72D33', backgroundColor: '#F72D33' },
  buttonText: { color: '#696969', fontSize: 14, fontWeight: '700' },
  primaryText: { color: '#FFFFFF' },
  textButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6, alignSelf: 'flex-start' },
  centeredButton: { alignSelf: 'center' },
  link: { color: '#F72D33', fontSize: 13, fontWeight: '600' },
  hint: { color: '#696969', fontSize: 12, lineHeight: 18, flexShrink: 1 },
  requestTitle: { color: '#111111', fontSize: 14, textAlign: 'center', fontWeight: '600' },
  status: { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: '#F5F5F5', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10 },
  statusText: { color: '#26734D', fontSize: 14, fontWeight: '700' },
  pendingText: { color: '#696969', fontSize: 14, fontWeight: '700' },
  dim: { opacity: 0.5 },
  error: { color: '#B4232A', fontSize: 13, lineHeight: 18 },
  backdrop: { flex: 1, padding: 16, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center' },
  dialog: { width: '100%', maxWidth: 520, maxHeight: '85%', backgroundColor: '#FFFFFF', borderRadius: 20, overflow: 'hidden' },
  dialogHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, gap: 12 },
  heading: { fontSize: 20, fontWeight: '700', color: '#111111', marginBottom: 4 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', paddingHorizontal: 12, gap: 4, borderBottomWidth: 1, borderBottomColor: '#E2E2E2' },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  selectedTab: { borderBottomColor: '#F72D33' },
  tabText: { fontSize: 13, color: '#696969' },
  selectedText: { color: '#F72D33', fontWeight: '700' },
  friendList: { padding: 20, gap: 14 },
  friendCard: { gap: 10, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: '#E2E2E2' },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, justifyContent: 'space-between' },
  identity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  identityCopy: { flex: 1, minWidth: 0 },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: { backgroundColor: '#FDE8E9', alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: '#F72D33', fontSize: 16, fontWeight: '700' },
  name: { color: '#111111', fontSize: 15, fontWeight: '700', flexShrink: 1 },
  emptyFriends: { alignItems: 'center', gap: 12, paddingVertical: 16 },
  emptyTitle: { color: '#111111', fontSize: 18, fontWeight: '700', textAlign: 'center' },
  emptyCopy: { color: '#696969', fontSize: 13, lineHeight: 20, textAlign: 'center' },
});
