'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  enqueueSnap,
  listQueuedSnaps,
  removeQueuedSnap,
  sha256Hex,
  type QueuedSnap,
} from '@/lib/offlineQueue';

interface Props {
  taskId: string;
  taskCode: string;
  boothCode: string;
  workerId: string;
  workerCode: string;
  onSubmitted: () => void;
}

export function LiveProofCamera({
  taskId,
  taskCode,
  boothCode,
  workerId,
  workerCode,
  onSubmitted,
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<string>('Starting live camera...');
  const [busy, setBusy] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);

  useEffect(() => {
    let active = true;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setStatus('Live camera ready (gallery disabled).');
      })
      .catch(() => setStatus('Allow camera permission in browser settings to capture proof.'));

    listQueuedSnaps().then((items) => setQueuedCount(items.length));

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function uploadSnapItem(item: QueuedSnap) {
    const supabase = createClient();
    const path = `${item.workerId}/${Date.now()}_${item.sha256.slice(0, 12)}.jpg`;
    const { error: uploadErr } = await supabase.storage
      .from('proof-snaps')
      .upload(path, item.jpegBlob, { contentType: 'image/jpeg', upsert: false });
    if (uploadErr) throw uploadErr;

    const { error: dbErr } = await supabase.from('task_proof_snaps').insert({
      task_id: item.taskId,
      worker_id: item.workerId,
      storage_path: path,
      sha256_hash: item.sha256,
      gps_lat: item.lat,
      gps_lng: item.lng,
      gps_accuracy_m: item.accuracy,
      captured_at: item.capturedAtIso,
    });
    if (dbErr) throw dbErr;
  }

  async function flushOfflineQueue() {
    setBusy(true);
    try {
      const items = await listQueuedSnaps();
      let synced = 0;
      for (const item of items) {
        await uploadSnapItem(item);
        await removeQueuedSnap(item.localId);
        synced += 1;
      }
      setQueuedCount(0);
      setStatus(`Synced ${synced} queued snap(s).`);
      onSubmitted();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Sync paused; still offline.');
    } finally {
      setBusy(false);
    }
  }

  async function captureAndSubmit() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    setBusy(true);
    setStatus('Locking GPS & stamping watermark...');

    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0,
        })
      );

      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const now = new Date();
      const istText = now.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'medium',
      });
      const stripH = Math.max(76, Math.round(canvas.height * 0.11));
      ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
      ctx.fillRect(0, canvas.height - stripH, canvas.width, stripH);

      ctx.fillStyle = '#5eead4';
      ctx.font = `bold ${Math.max(15, Math.round(stripH * 0.25))}px sans-serif`;
      ctx.fillText(
        `Booth ${boothCode} | ${taskCode} | Worker ${workerCode}`,
        16,
        canvas.height - stripH + Math.round(stripH * 0.42)
      );
      ctx.fillStyle = '#f8fafc';
      ctx.font = `${Math.max(13, Math.round(stripH * 0.21))}px monospace`;
      ctx.fillText(
        `GPS ${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)} (±${Math.round(pos.coords.accuracy)}m) | ${istText} IST`,
        16,
        canvas.height - Math.round(stripH * 0.22)
      );

      const jpegBlob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Image capture failed'))),
          'image/jpeg',
          0.86
        )
      );
      const sha256 = await sha256Hex(jpegBlob);

      const item: QueuedSnap = {
        localId: `${Date.now()}-${sha256.slice(0, 8)}`,
        taskId,
        workerId,
        boothCode,
        sha256,
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        capturedAtIso: now.toISOString(),
        jpegBlob,
      };

      if (navigator.onLine) {
        try {
          await uploadSnapItem(item);
          setStatus('Proof snap uploaded & sent to reality check.');
          onSubmitted();
        } catch {
          await enqueueSnap(item);
          setQueuedCount((c) => c + 1);
          setStatus('Saved offline in tablet queue (will sync on signal).');
        }
      } else {
        await enqueueSnap(item);
        setQueuedCount((c) => c + 1);
        setStatus('Offline: saved securely with SHA-256 hash.');
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Enable GPS location to capture proof.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="aspect-video w-full rounded-xl bg-black object-cover"
      />
      <p className="text-xs text-slate-300">{status}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={captureAndSubmit}
          className="rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-500 disabled:opacity-50"
        >
          {busy ? 'Working...' : 'Snap Geo-Verified Proof'}
        </button>
        {queuedCount > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={flushOfflineQueue}
            className="rounded-xl border border-amber-500/50 bg-amber-950/60 px-4 py-2.5 text-sm font-medium text-amber-200"
          >
            Sync Offline Queue ({queuedCount})
          </button>
        )}
      </div>
    </div>
  );
}

