import { ProfileLink } from './ProfileLink';
import { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../lib/typography';
import Check from 'lucide-react-native/icons/check';
import X from 'lucide-react-native/icons/x';
import UsersRound from 'lucide-react-native/icons/users-round';
import { FriendshipRefreshContext, type FriendshipState } from '../hooks/useFriendships';
import { acceptFriendRequest, loadFriendship, removeFriendRequest, sendFriendRequest,
  type FriendEntry, type Friendship } from '../lib/friends';

type Action = 'send' | 'accept' | 'remove';
function FriendButtons({ relationship, userId, busy, onAction }: {
  relationship: Friendship | null; userId: string; busy: boolean; onAction: (action: Action) => void;
}) {
  const button = (label: string, action: Action) => <Pressable key={label} accessibilityRole="button"
    accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={() => onAction(action)}
    style={({ pressed }) => [styles.button, styles.friendActionButton, (pressed || busy) && styles.dim]}>
    <Text style={styles.buttonText}>{label}</Text>
  </Pressable>;
  return <View style={styles.actions}>
    {!relationship ? button('Add friend', 'send') : relationship.status === 'accepted' ? <>
      <Text style={styles.copy}>Friends</Text>{button('Remove friend', 'remove')}
    </> : relationship.requester_id === userId ? <>
      {button('Cancel request', 'remove')}<Text style={[styles.copy, styles.requestSent]}>Request sent</Text>
    </> : <>{button('Accept request', 'accept')}{button('Decline request', 'remove')}</>}
    {busy ? <ActivityIndicator accessibilityLabel="Updating friendship" color="#F72D33" /> : null}
  </View>;
}

async function applyAction(action: Action, relationship: Friendship | null, userId: string, otherId: string) {
  if (action === 'send') await sendFriendRequest(userId, otherId);
  else if (relationship && action === 'accept') await acceptFriendRequest(relationship.id);
  else if (relationship) await removeFriendRequest(relationship.id);
}

export function FriendRequestButton({ userId, otherId }: { userId: string; otherId: string }) {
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
      await applyAction(action, relationship, userId, otherId);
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
  return <View style={styles.section}>
    {loading ? <ActivityIndicator accessibilityLabel="Loading friendship status" color="#F72D33" />
      : !error ? <FriendButtons relationship={relationship} userId={userId} busy={busy} onAction={action => void act(action)} /> : null}
    {error ? <>
      <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => setAttempt(value => value + 1)} style={styles.button}>
        <Text style={styles.buttonText}>Retry friendship status</Text>
      </Pressable>
    </> : null}
  </View>;
}

function FriendIdentity({ row, onNavigate }: { row: FriendEntry; onNavigate?: () => void }) {
  return <ProfileLink member={row.member} onNavigate={onNavigate} style={styles.identity}>
    {row.member.author_photo_url ? <Image source={{ uri: row.member.author_photo_url }}
      accessibilityLabel={`${row.member.author_name}'s profile photo`} style={styles.avatar} />
      : <View style={[styles.avatar, styles.avatarFallback]}><Text style={styles.avatarLetter}>{row.member.author_name.slice(0, 1).toUpperCase()}</Text></View>}
    <Text style={styles.name}>{row.member.author_name}</Text>
  </ProfileLink>;
}

export function ProfileFriends({ state, signedIn }: { state: FriendshipState; signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const { friends, incoming, loaded, error, busyId, refresh, respond } = state;
  const close = () => { if (!busyId) setOpen(false); };
  useEffect(() => {
    if (!open || Platform.OS !== 'web') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); if (!busyId) setOpen(false); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busyId]);

  return <View style={styles.profileFriends}>
    <Pressable accessibilityRole="button" accessibilityLabel={!loaded ? error ? 'Retry loading friends' : 'Loading friends'
      : `View friends, ${friends.length} ${friends.length === 1 ? 'friend' : 'friends'}`}
      accessibilityState={{ expanded: open, disabled: !signedIn || (!loaded && !error) }}
      disabled={!signedIn || (!loaded && !error)}
      onPress={() => { if (loaded) setOpen(true); else void refresh(); }}
      style={({ pressed }) => [styles.countButton, pressed && styles.dim]}>
      <UsersRound color="#F72D33" size={20} />
      <Text style={styles.countText}>{!loaded ? error ? 'Friends unavailable' : 'Loading friends…'
        : `${friends.length} ${friends.length === 1 ? 'friend' : 'friends'}`}</Text>
    </Pressable>
    {error ? <View style={styles.errorPanel}>
      <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      <Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.button}><Text style={styles.buttonText}>Retry friends</Text></Pressable>
    </View> : null}
    {incoming.length ? <View style={styles.requests}>
      <Text style={styles.requestHeading}>FRIEND REQUESTS</Text>
      {incoming.map(row => <View key={row.id} testID={`friend-request-${row.id}`} style={styles.requestCard}>
        <View style={styles.requestIdentity}><FriendIdentity row={row} /><Text style={styles.requestCopy}>Wants to be your friend</Text></View>
        <View style={styles.requestActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Accept request" accessibilityHint={`Accept ${row.member.author_name}'s friend request`}
            disabled={Boolean(busyId)} onPress={() => void respond(row, true)} style={[styles.iconButton, styles.acceptButton, busyId && styles.dim]}>
            {busyId === row.id ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Check color="#FFFFFF" size={21} />}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Decline request" accessibilityHint={`Decline ${row.member.author_name}'s friend request`}
            disabled={Boolean(busyId)} onPress={() => void respond(row, false)} style={[styles.iconButton, styles.declineButton, busyId && styles.dim]}>
            <X color="#696969" size={21} />
          </Pressable>
        </View>
      </View>)}
    </View> : null}
    {open ? <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View accessibilityRole="dialog" accessibilityLabel="Your friends" accessibilityViewIsModal style={styles.dialog}>
          <View style={styles.dialogHeader}>
            <View><Text accessibilityRole="header" style={styles.heading}>Your friends</Text><Text style={styles.copy}>{friends.length} {friends.length === 1 ? 'friend' : 'friends'}</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close friends list" disabled={Boolean(busyId)} onPress={close} style={styles.iconButton}><X color="#696969" size={23} /></Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.friendList}>
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {!friends.length ? <View style={styles.emptyFriends}><UsersRound size={38} color="#F72D33" /><Text style={styles.emptyTitle}>Your circle starts here</Text><Text style={styles.emptyCopy}>Visit a member profile to add a friend.</Text></View>
              : friends.map(row => <View key={row.id} testID={`friend-${row.member.user_id}`} style={styles.friendRow}>
                <FriendIdentity row={row} onNavigate={() => setOpen(false)} />
                <Pressable accessibilityRole="button" accessibilityLabel="Remove friend" disabled={Boolean(busyId)}
                  onPress={() => void respond(row, false)} style={styles.removeButton}><Text style={styles.buttonText}>Remove</Text></Pressable>
              </View>)}
          </ScrollView>
        </View>
      </View>
    </Modal> : null}
  </View>;
}

const styles = StyleSheet.create({
  profileFriends: { alignItems: 'center', alignSelf: 'stretch', gap: 16, marginTop: 4 },
  countButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: '#FDE8E9' },
  countText: { fontSize: 14, fontWeight: '700', color: '#111111', textAlign: 'center' },
  requests: { width: '100%', maxWidth: 480, gap: 10 },
  requestHeading: { color: '#696969', fontSize: 10, fontWeight: '700', letterSpacing: 1.2, textAlign: 'center', marginBottom: 2 },
  requestCard: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: '#E2E2E2', backgroundColor: '#FFFFFF' },
  requestIdentity: { flex: 1, minWidth: 0 },
  requestCopy: { color: '#696969', fontSize: 11, marginTop: 3 },
  requestActions: { flexDirection: 'row', gap: 6 },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  acceptButton: { backgroundColor: '#F72D33' },
  declineButton: { backgroundColor: '#F5F5F5', borderWidth: 1, borderColor: '#E2E2E2' },
  errorPanel: { gap: 8, alignItems: 'center' },
  backdrop: { flex: 1, padding: 16, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center' },
  dialog: { width: '100%', maxWidth: 480, maxHeight: '80%', backgroundColor: '#FFFFFF', borderRadius: 16, overflow: 'hidden' },
  dialogHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#E2E2E2' },
  friendList: { padding: 20, gap: 12 },
  friendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 8 },
  removeButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  avatarFallback: { backgroundColor: '#FDE8E9', alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: '#F72D33', fontSize: 15, fontWeight: '700' },
  emptyFriends: { alignItems: 'center', gap: 12, paddingVertical: 24 },
  emptyTitle: { color: '#111111', fontSize: 18, fontWeight: '700', textAlign: 'center' },
  emptyCopy: { color: '#696969', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  section: { gap: 12, marginVertical: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  friendActionButton: { width: 144, alignItems: 'center', flexShrink: 0 },
  requestSent: { fontStyle: 'italic' },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: '#E2E2E2', borderRadius: 10, alignSelf: 'flex-start', backgroundColor: '#FFFFFF' },
  buttonText: { color: '#F72D33', fontSize: 14, fontWeight: '700' },
  dim: { opacity: 0.5 },
  heading: { color: '#111111', fontSize: 18, fontWeight: '700' },
  copy: { color: '#696969', fontSize: 14 },
  error: { color: '#F72D33', fontSize: 14 },
  card: { gap: 12, padding: 14, backgroundColor: '#FFFFFF', borderRadius: 12 },
  identity: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  avatar: { width: 36, height: 36, borderRadius: 18 },
  name: { color: '#111111', fontSize: 16, fontWeight: '700', flexShrink: 1 },
});
