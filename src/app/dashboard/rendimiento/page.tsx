import React from 'react';
import { getGlobalPerformanceOverviewAction } from '@/app/actions/global-performance-actions';
import GlobalPerformanceClient from './GlobalPerformanceClient';

export default async function GlobalPerformancePage() {
  const initialData = await getGlobalPerformanceOverviewAction();

  return (
    <div className="min-h-screen bg-slate-50/70 p-4 sm:p-6 lg:p-8">
      <GlobalPerformanceClient initialData={initialData} />
    </div>
  );
}
