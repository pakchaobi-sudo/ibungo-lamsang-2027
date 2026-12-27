import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { createServerSupabase } from '@/lib/supabase/server';
import { TabletWorkspace } from '@/components/TabletWorkspace';

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-7xl px-4 py-8 text-sm text-slate-400">
          Loading Ibungo 2027 Tablet Command...
        </main>
      }
    >
      <WorkspaceLoader />
    </Suspense>
  );
}

async function WorkspaceLoader() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey || !url.startsWith('https://')) {
    return (
      <main className="mx-auto max-w-lg px-6 py-12 text-sm text-amber-300">
        Missing or invalid Vercel Environment Variables: check{' '}
        <code>NEXT_PUBLIC_SUPABASE_URL</code> (must start with{' '}
        <code>https://</code>) and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,
        then redeploy.
      </main>
    );
  }

  let userId: string | null = null;
  let loadError: string | null = null;

  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error && error.name !== 'AuthSessionMissingError') {
      loadError = error.message;
    } else {
      userId = user?.id ?? null;
    }
  } catch (err) {
    loadError = err instanceof Error ? err.message : 'Supabase connection failed';
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-lg px-6 py-12 text-sm text-rose-300">
        Server check message: {loadError}
      </main>
    );
  }

  if (!userId) {
    redirect('/login');
  }

  const supabase = await createServerSupabase();
  const [
    { data: profile },
    { data: booths },
    { data: tasks },
    { data: rawSnaps },
    { data: leaderboard },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, worker_code, display_name, role, assigned_booth_code')
      .eq('id', userId)
      .maybeSingle(),
    supabase
      .from('booths')
      .select('booth_code, station_name, target_two_way, target_three_way')
      .order('booth_number', { ascending: true }),
    supabase
      .from('field_tasks')
      .select('id, task_code, title_en, pillar, booth_code, base_points')
      .eq('is_active', true)
      .order('created_at', { ascending: false }),
    supabase
      .from('task_proof_snaps')
      .select(
        'id, task_id, status, auto_flag_reason, distance_from_target_m, gps_accuracy_m, storage_path'
      )
      .in('status', ['pending', 'needs_review'])
      .order('uploaded_at', { ascending: false })
      .limit(20),
    supabase
      .from('v_worker_leaderboard')
      .select('worker_code, display_name, assigned_booth_code, total_points')
      .limit(20),
  ]);

  if (!profile) {
    redirect('/login');
  }

  const snaps = await Promise.all(
    (rawSnaps ?? []).map(async (s) => {
      const { data } = await supabase.storage
        .from('proof-snaps')
        .createSignedUrl(s.storage_path, 300);
      return { ...s, signedUrl: data?.signedUrl ?? null };
    })
  );

  return (
    <TabletWorkspace
      profile={profile}
      booths={booths ?? []}
      tasks={tasks ?? []}
      snaps={snaps}
      leaderboard={leaderboard ?? []}
    />
  );
}
