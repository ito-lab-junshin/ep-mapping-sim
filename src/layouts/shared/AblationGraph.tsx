import { useEffect, useRef } from 'react';
import type { AblationMetrics } from '../../core/ablation/AblationController';

interface Sample { t: number; imp?: number; force?: number; power?: number }
const WINDOW_S = 60;

/**
 * 通電中のインピーダンス（黄）と接触圧（白）の時間経過のグラフ（実機の通電画面の下段にある帯）。
 * 通電が始まるたびに描き直し、止まった後も最後の通電の波形を残す。地は黒。
 */
export function AblationGraph({ metrics, active, height = 70, showForce = true }: { metrics: AblationMetrics | null; active: boolean; height?: number; /** 接触圧の線を描くか（接触圧のないシステム風では false） */ showForce?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const samples = useRef<Sample[]>([]);
  const lastT = useRef(-1);

  useEffect(() => {
    const m = metrics;
    if (active && m && m.energy === 'rf') {
      if (m.elapsedS < lastT.current) samples.current = [];      // 新しい通電
      lastT.current = m.elapsedS;
      samples.current.push({ t: m.elapsedS, imp: m.localImpedanceOhm, force: m.contactForceG, power: m.powerW });
    } else if (!active) {
      lastT.current = -1;
    }
    const c = canvas.current; if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== w * dpr || c.height !== h * dpr) { c.width = w * dpr; c.height = h * dpr; }
    const ctx = c.getContext('2d'); if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2a2f3a'; ctx.lineWidth = 1;
    for (let s = 0; s <= WINDOW_S; s += 10) { const x = (s / WINDOW_S) * w; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    const S = samples.current;
    const line = (key: 'imp' | 'force', color: string, lo: number, hi: number) => {
      ctx.strokeStyle = color; ctx.lineWidth = 1.4; ctx.beginPath(); let started = false;
      for (const p of S) { const v = p[key]; if (v == null) continue; const x = (p.t / WINDOW_S) * w; const y = h - ((v - lo) / (hi - lo)) * (h - 8) - 4; if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y); }
      ctx.stroke();
    };
    line('imp', '#f5d64a', 60, 180);
    if (showForce) line('force', '#ffffff', 0, 40);
    ctx.fillStyle = '#9aa3b2'; ctx.font = '10px sans-serif';
    ctx.fillText('Imp (Ω) 60–180', 6, 11);
    if (showForce) { ctx.fillStyle = '#ffffff'; ctx.fillText('Force (g) 0–40', 96, 11); }
    ctx.fillStyle = '#9aa3b2'; ctx.fillText(`0–${WINDOW_S} s`, w - 44, h - 4);
  }, [metrics, active, showForce]);

  return <canvas ref={canvas} className="abl-graph" style={{ width: '100%', height }} aria-label="通電中のインピーダンスと接触圧の推移" />;
}
