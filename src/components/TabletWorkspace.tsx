'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { PILLARS, type Lang } from '@/lib/i18n';
import { LiveProofCamera } from './LiveProofCamera';

interface Profile {
  id: string;
  worker_code: string;
  display_name: string;
  role: 'candidate' | 'admin' | 'supervisor' | 'booth_agent' | 'worker';
  assigned_booth_code: string | null;
}

interface Booth {
  booth_code: string;
  station_name: string;
  target_two_way: number;
  target_three_way: number;
}

interface Task {
  id: string;
  task_code: string;
  title_en: string;
  pillar: string;
  booth_code: string;
  base_points: number;
}

interface Snap {
  id: string;
  task_id: string;
  status: string;
  auto_flag_reason: string | null;
  distance_from_target_m: number | null;
  gps_accuracy_m: number;
  signedUrl: string | null;
}

interface LeaderRow {
  worker_code: string;
  display_name: string;
  assigned_booth_code: string | null;
  total_points: number;
}

interface Props {
  profile: Profile;
  booths: Booth[];
  tasks: Task[];
  snaps: Snap[];
  leaderboard: LeaderRow[];
}

export function TabletWorkspace({ profile, booths, tasks, snaps, leaderboard }: Props) {
  const router = useRouter();
  const isCoordinator = ['candidate', 'admin', 'supervisor'].includes(profile.role);
  const [lang, setLang] = useState<Lang>('en');
  const [selectedBooth, setSelectedBooth] = useState(booths[0]?.booth_code ?? '17/1');
  const [titleEn, setTitleEn] = useState('');
  const [pillar, setPillar] = useState<string>('livelihood');
  const [points, setPoints] = useState(25);
  const [activeTask, setActiveTask] = useState<Task | null>(tasks[0] ?? null);
  const [notice, setNotice] = useState<string | null>(null);

  async function createTask(e: React.FormEvent) {
    e.preventDefault();
    if (!titleEn.trim()) return;
    const supabase = createClient();
    const taskCode = `TASK-${Date.now().toString().slice(-5)}`;
    const { error } = await supabase.from('field_tasks').insert({
      task_code: taskCode,
      title_en: titleEn.trim(),
      pillar,
      booth_code: selectedBooth,
      base_points: points,
      assigned_by: profile.id,
    });
    if (error) {
      setNotice(error.message);
      return;
    }
    setTitleEn('');
    setNotice(`Assigned ${taskCode} to booth ${selectedBooth}.`);
    router.refresh();
  }

  async function reviewSnap(snapId: string, decision: 'verified' | 'resnap' | 'rejected') {
    const supabase = createClient();
    const { error } = await supabase
      .from('task_proof_snaps')
      .update({
        status: decision,
        reviewed_by: profile.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', snapId);
    if (error) {
      setNotice(error.message);
      return;
    }
    setNotice(`Snap marked ${decision}.`);
    router.refresh();
  }

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace('/login');
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-5">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-400">
            17-Lamsang AC • {profile.worker_code} • {profile.role}
          </p>
          <h1 className="text-xl font-bold text-white">Ibungo 2027 Tablet Command</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLang((l) => (l === 'en' ? 'mni' : 'en'))}
            className="rounded-lg border border-teal-500/40 bg-teal-950/60 px-3 py-2 text-xs font-medium text-teal-200"
          >
            {lang === 'en' ? 'Meiteilon' : 'English'}
          </button>
          <button
            type="button"
            onClick={signOut}
            className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300"
          >
            Sign out
          </button>
        </div>
      </header>

      {notice && (
        <div className="mt-4 rounded-xl border border-teal-600/40 bg-teal-950/40 px-4 py-2.5 text-xs text-teal-200">
          {notice}
        </div>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-12">
        <section className="space-y-4 lg:col-span-5">
          {isCoordinator && (
            <form
              onSubmit={createTask}
              className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4"
            >
              <h2 className="text-sm font-semibold text-white">Assign Field Task On The Move</h2>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={selectedBooth}
                  onChange={(e) => setSelectedBooth(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
                >
                  {booths.map((b) => (
                    <option key={b.booth_code} value={b.booth_code}>
                      Booth {b.booth_code}
                    </option>
                  ))}
                </select>
                <select
                  value={pillar}
                  onChange={(e) => setPillar(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
                >
                  {PILLARS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {lang === 'en' ? p.en : p.mni}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                required
                placeholder="Task instruction (e.g., Drain survey near school)"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
              />
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={5}
                  max={500}
                  value={points}
                  onChange={(e) => setPoints(Number(e.target.value))}
                  className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
                />
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-500"
                >
                  Dispatch Task
                </button>
              </div>
            </form>
          )}

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <h2 className="text-sm font-semibold text-white">Active Tasks ({tasks.length})</h2>
            <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
              {tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => setActiveTask(task)}
                  className={`w-full rounded-xl border p-3 text-left text-sm ${
                    activeTask?.id === task.id
                      ? 'border-teal-500 bg-teal-950/40'
                      : 'border-slate-800 bg-slate-950'
                  }`}
                >
                  <div className="flex justify-between text-xs text-teal-400">
                    <span>
                      {task.task_code} • Booth {task.booth_code}
                    </span>
                    <span>+{task.base_points} pts</span>
                  </div>
                  <p className="mt-1 font-medium text-white">{task.title_en}</p>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="space-y-4 lg:col-span-7">
          {activeTask && (
            <LiveProofCamera
              taskId={activeTask.id}
              taskCode={activeTask.task_code}
              boothCode={activeTask.booth_code}
              workerId={profile.id}
              workerCode={profile.worker_code}
              onSubmitted={() => router.refresh()}
            />
          )}

          {isCoordinator && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <h2 className="text-sm font-semibold text-white">
                Reality-Check Snap Queue ({snaps.length})
              </h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {snaps.map((snap) => (
                  <div
                    key={snap.id}
                    className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-3"
                  >
                    {snap.signedUrl && (
                      <img
                        src={snap.signedUrl}
                        alt="Submitted field proof"
                        className="h-36 w-full rounded-lg object-cover"
                      />
                    )}
                    <p className="text-xs text-slate-300">
                      Status: <strong className="text-white">{snap.status}</strong> • ±
                      {Math.round(snap.gps_accuracy_m)}m
                      {snap.distance_from_target_m !== null
                        ? ` • ${snap.distance_from_target_m}m from pin`
                        : ''}
                    </p>
                    {snap.auto_flag_reason && (
                      <p className="text-xs text-amber-400">Flag: {snap.auto_flag_reason}</p>
                    )}
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => reviewSnap(snap.id, 'verified')}
                        className="flex-1 rounded-lg bg-emerald-700 px-2 py-1.5 text-xs font-semibold text-white"
                      >
                        Verify
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewSnap(snap.id, 'resnap')}
                        className="flex-1 rounded-lg bg-amber-700 px-2 py-1.5 text-xs font-semibold text-white"
                      >
                        Re-snap
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewSnap(snap.id, 'rejected')}
                        className="flex-1 rounded-lg bg-rose-800 px-2 py-1.5 text-xs font-semibold text-white"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <h2 className="text-sm font-semibold text-white">Worker Points Leaderboard</h2>
            <div className="mt-2 divide-y divide-slate-800 text-sm">
              {leaderboard.map((row, idx) => (
                <div key={row.worker_code} className="flex items-center justify-between py-2">
                  <span>
                    {idx + 1}. {row.display_name}{' '}
                    <span className="text-xs text-slate-400">({row.worker_code})</span>
                  </span>
                  <span className="font-semibold text-teal-400">{row.total_points} pts</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

