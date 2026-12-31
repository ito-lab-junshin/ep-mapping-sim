import { useEffect, useRef } from 'react';
import type { SimulationEngine } from '../core/sim/SimulationEngine';
import { useSim } from '../state/store';

/**
 * 通電中の音（実機の発生装置の通電音に相当。教育用の合図で、製品の音を模したものではない）。
 * RF：1 秒ごとの短い音。クライオ：2 秒ごとの低い音。PFA は通電が一瞬なので、通電のたびに 1 回。
 * 「通電音」（通電の欄）で消せる。WebAudio が使えない所では何もしない
 */
export function AblationSound({ engine }: { engine: SimulationEngine }) {
  const on = useSim((s) => s.ablationSound);
  const ctx = useRef<AudioContext | null>(null);
  const lastBeep = useRef(0);
  const lastLesions = useRef(engine.lesions.length);
  useEffect(() => {
    if (!on) return;
    const beep = (freq: number, ms: number, gain = 0.08) => {
      try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        ctx.current ??= new Ctx();
        const ac = ctx.current;
        if (ac.state === 'suspended') void ac.resume();
        const t0 = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
        o.type = 'square'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.005); g.gain.setValueAtTime(gain, t0 + ms / 1000 - 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
        o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + ms / 1000 + 0.02);
      } catch { /* 音が出せない環境 */ }
    };
    const id = setInterval(() => {
      const a = engine.ablation.active;
      const now = performance.now();
      if (a) {
        const period = a.energy === 'cryo' ? 2000 : 1000;
        if (now - lastBeep.current >= period) { lastBeep.current = now; beep(a.energy === 'cryo' ? 440 : 880, a.energy === 'cryo' ? 160 : 90); }
      } else if (engine.lesions.length > lastLesions.current && engine.lesions[engine.lesions.length - 1]?.energy === 'pfa') {
        beep(660, 180, 0.1);
      }
      lastLesions.current = engine.lesions.length;
    }, 100);
    return () => clearInterval(id);
  }, [on, engine]);
  useEffect(() => () => { void ctx.current?.close().catch(() => {}); ctx.current = null; }, []);
  return null;
}
