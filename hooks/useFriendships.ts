import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { acceptFriendRequest, loadFriends, removeFriendRequest, type FriendEntry } from '../lib/friends';

export const FriendshipRefreshContext = createContext<() => Promise<void>>(async () => {});

export function useFriendships(userId: string | null) {
  const [snapshot, setSnapshot] = useState<{ ownerId: string; rows: FriendEntry[]; loaded: boolean; error: string } | null>(null);
  const [busy, setBusy] = useState<{ ownerId: string; id: string } | null>(null);
  const version = useRef(0);
  const locked = useRef(false);
  const currentUser = useRef(userId);
  currentUser.current = userId;

  const refresh = useCallback(async () => {
    if (!userId) return;
    const request = ++version.current;
    try {
      const rows = await loadFriends(userId);
      if (request === version.current && currentUser.current === userId) {
        setSnapshot({ ownerId: userId, rows, loaded: true, error: '' });
      }
    } catch {
      if (request === version.current && currentUser.current === userId) {
        setSnapshot(current => ({ ownerId: userId, rows: current?.ownerId === userId ? current.rows : [],
          loaded: current?.ownerId === userId && current.loaded,
          error: 'Could not refresh your friends. Please try again.' }));
      }
    }
  }, [userId]);

  useEffect(() => {
    setSnapshot(null);
    setBusy(null);
    void refresh();
    const resume = () => { if (AppState.currentState === 'active' && !locked.current) void refresh(); };
    // Poll while foregrounded so requests arrive without leaving the current page.
    const timer = setInterval(resume, 5 * 60_000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') resume(); });
    if (Platform.OS === 'web') window.addEventListener('focus', resume);
    return () => {
      version.current++;
      clearInterval(timer);
      subscription.remove();
      if (Platform.OS === 'web') window.removeEventListener('focus', resume);
    };
  }, [refresh]);

  async function respond(row: FriendEntry, accept: boolean) {
    if (!userId || locked.current) return false;
    locked.current = true;
    version.current++;
    setBusy({ ownerId: userId, id: row.id });
    try {
      if (accept) await acceptFriendRequest(row.id);
      else await removeFriendRequest(row.id);
      if (currentUser.current !== userId) return false;
      version.current++;
      // Update only after the server confirms; a failed response keeps the card.
      setSnapshot(current => current?.ownerId === userId ? { ...current, error: '', rows: accept
        ? current.rows.map(item => item.id === row.id ? { ...item, status: 'accepted' } : item)
        : current.rows.filter(item => item.id !== row.id) } : current);
      await refresh();
      return true;
    } catch {
      if (currentUser.current === userId) setSnapshot(current => current?.ownerId === userId
        ? { ...current, error: 'Could not save your response. Please try again.' } : current);
      return false;
    } finally {
      locked.current = false;
      if (currentUser.current === userId) setBusy(null);
    }
  }

  const visible = snapshot?.ownerId === userId ? snapshot : null;
  const rows = visible?.rows ?? [];
  return {
    friends: rows.filter(row => row.status === 'accepted'),
    incoming: rows.filter(row => row.status === 'pending' && row.recipient_id === userId),
    sent: rows.filter(row => row.status === 'pending' && row.requester_id === userId),
    loaded: !userId || Boolean(visible?.loaded), error: visible?.error ?? '',
    busyId: busy?.ownerId === userId ? busy.id : null, refresh, respond,
  };
}

export type FriendshipState = ReturnType<typeof useFriendships>;
