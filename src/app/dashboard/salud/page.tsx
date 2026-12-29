import React from 'react';
import { getClubHealthOverviewAction } from '@/app/actions/clinical-health-actions';
import ClubHealthClient from './ClubHealthClient';

export const dynamic = 'force-dynamic';

export default async function ClubHealthPage() {
  const initialData = await getClubHealthOverviewAction();

  return (
    <div className="min-h-screen bg-slate-50/70 p-4 sm:p-6 lg:p-8">
      <ClubHealthClient initialData={initialData} />
    </div>
  );
}
