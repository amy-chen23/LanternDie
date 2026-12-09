import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { loadBadgeProgress, type BadgeProgress } from '../lib/badges';

export function useBadgeProgress(userId: string | null, enabled: boolean, creditVersion: string) {
  const [result,setResult] = useState<{ userId: string; data: BadgeProgress | null; error: string } | null>(null);
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled || !userId) return;
    let active=true;
    let request=0;
    const refresh=async () => {
      const version=++request;
      try {
        const data=await loadBadgeProgress();
        if (active && version===request) setResult({ userId,data,error:'' });
      } catch {
        if (active && version===request) setResult(current => ({ userId,
          data: current?.userId===userId ? current.data : null,error:'Could not refresh badges. Please try again.' }));
      }
    };
    void refresh();
    const resume=() => { if (AppState.currentState==='active') void refresh(); };
    const timer=setInterval(resume,5*60_000);
    const subscription=AppState.addEventListener('change',state => { if (state==='active') resume(); });
    if (Platform.OS==='web') window.addEventListener('focus',resume);
    return () => { active=false; clearInterval(timer); subscription.remove(); if (Platform.OS==='web') window.removeEventListener('focus',resume); };
  },[userId,enabled,creditVersion,attempt]);
  const current=result?.userId===userId ? result : null;
  return { data:current?.data ?? null,error:current?.error ?? '',retry:() => setAttempt(value => value+1) };
}

export type BadgeProgressState = ReturnType<typeof useBadgeProgress>;
