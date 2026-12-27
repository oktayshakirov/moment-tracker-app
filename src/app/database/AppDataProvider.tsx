import React, { createContext, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { openAppDatabase } from '@/shared/persistence/db';
import { CategoryRepository } from '@/features/categories/data/categoryRepository';
import { MomentRepository } from '@/features/moments/data/momentRepository';
import { syncAllWidgets } from '@/widgets/syncWidgets';
import { syncAllReminders } from '@/features/reminders/reminderScheduler';
import { remindersArriveOnTime } from '@/features/reminders/exactAlarms';

export type AppRepositories = {
  categories: CategoryRepository;
  moments: MomentRepository;
};

const RepoContext = createContext<AppRepositories | null>(null);

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [repos, setRepos] = useState<AppRepositories | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const db = await openAppDatabase();
      if (cancelled) return;
      const moments = new MomentRepository(db);
      setRepos({
        categories: new CategoryRepository(db),
        moments,
      });
      void syncAllWidgets(moments);
      void syncAllReminders(moments);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The app often stays in memory for days, so the start above isn't enough.
  useEffect(() => {
    if (!repos) return;
    let wasInBackground = false;
    let wereOnTime = remindersArriveOnTime();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        wasInBackground = true;
      } else if (state === 'active' && wasInBackground) {
        wasInBackground = false;
        void syncAllWidgets(repos.moments);
        // Exact times were just allowed: plan the waiting reminders again,
        // otherwise they keep the old, inexact alarm.
        const onTime = remindersArriveOnTime();
        if (onTime && !wereOnTime) void syncAllReminders(repos.moments);
        wereOnTime = onTime;
      }
    });
    return () => subscription.remove();
  }, [repos]);

  if (!repos) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return <RepoContext.Provider value={repos}>{children}</RepoContext.Provider>;
}

export function useRepositories(): AppRepositories {
  const ctx = useContext(RepoContext);
  if (!ctx) throw new Error('useRepositories must be used within AppDataProvider');
  return ctx;
}
