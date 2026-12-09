import { supabase } from './supabase';

export type BadgeProgress = {
  first_report: boolean;
  kill_streak: boolean;
  weekly_top_killer: boolean;
  monthly_top_killer: boolean;
  local_star: boolean;
  local_star_available: boolean;
  best_streak: number;
};

export async function loadBadgeProgress(): Promise<BadgeProgress> {
  if (!supabase) throw new Error('Sign in required.');
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const { data, error } = await supabase.rpc('get_my_badge_progress', { p_timezone: timeZone });
  if (error) throw error;
  if (!data || typeof data !== 'object' || !Number.isSafeInteger(data.best_streak) || data.best_streak<0
    || ['first_report','kill_streak','weekly_top_killer','monthly_top_killer','local_star','local_star_available'].some(key => typeof data[key] !== 'boolean')) {
    throw new Error('Could not read badge progress.');
  }
  return data as BadgeProgress;
}
