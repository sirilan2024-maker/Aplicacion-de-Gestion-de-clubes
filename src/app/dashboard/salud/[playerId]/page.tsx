import React from 'react';
import { getPlayerClinicalFileAction } from '@/app/actions/clinical-health-actions';
import PlayerHealthFileClient from './PlayerHealthFileClient';

export const dynamic = 'force-dynamic';

export default async function PlayerHealthFilePage({
  params,
}: {
  params: Promise<{ playerId: string }>;
}) {
  const { playerId } = await params;
  const initialData = await getPlayerClinicalFileAction(playerId);

  return (
    <div className="min-h-screen bg-slate-50/70 p-4 sm:p-6 lg:p-8">
      <PlayerHealthFileClient initialData={initialData} />
    </div>
  );
}
