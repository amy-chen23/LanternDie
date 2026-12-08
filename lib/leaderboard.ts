import { supabase } from './supabase';
import { loadProfilePhotos } from './profile-photo';

export type LeaderboardPeriod = 'weekly' | 'monthly';
export type LeaderboardEntry = {
  userId: string | null;
  name: string;
  initials: string;
  verifiedKills: number;
  avatarUrl: string | null;
};

function initialsFor(name: string): string {
  return name.split(/\s+/).slice(0, 2).map(part => part[0] ?? '').join('').toUpperCase();
}

export async function loadLeaderboard(period: LeaderboardPeriod): Promise<LeaderboardEntry[]> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('get_member_leaderboard', { p_period: period });
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('The leaderboard response was invalid.');

  const entries = data.map(row => {
    if (typeof row.user_id !== 'string' || !row.user_id || typeof row.display_name !== 'string' || typeof row.verified_kills !== 'number') {
      throw new Error('The leaderboard response contained an invalid ranking.');
    }
    return {
      userId: row.user_id as string,
      name: row.display_name,
      initials: initialsFor(row.display_name),
      verifiedKills: row.verified_kills,
      avatarUrl: null as string | null,
    };
  });
  const photos = await loadProfilePhotos(entries.map(entry => entry.userId));
  return entries.map(entry => ({ ...entry, avatarUrl: photos.get(entry.userId) ?? null }));
}
