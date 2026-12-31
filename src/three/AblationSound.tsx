import { useEffect, useRef } from 'react';
import type { SimulationEngine } from '../core/sim/SimulationEngine';
import { useSim } from '../state/store';

/**
 * 通電中の音（実機の発生装置の通電音に相当。教育用の合図で、製品の音を模したものではない）。
 * RF：通電している間、連続音（先生の指摘：焼灼中は連続音）。クライオ：2 秒ごとの低い音。PFA：通電のたびに 1 回の短い音。
 * 「通電音」（通電の欄）で消せる。WebAudio が使えない所では何もしない
 */
export function AblationSound({ engine }: { engine: SimulationEngine }) {
  const on = useSim((s) => s.ablationSound);
  const ctx = useRef<AudioContext | null>(null);
  const tone = useRef<{ o: OscillatorNode; g: GainNode } | null>(null);
  const lastBeep = useRef(0);
  const lastLesions = useRef(engine.lesions.length);
  useEffect(() => {
    const ac = () => {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      ctx.current ??= new Ctx();
      if (ctx.current.state === 'suspended') void ctx.current.resume();
      return ctx.current;
    };
    const beep = (freq: number, ms: number, gain = 0.08) => {
      try {
        const a = ac(); if (!a) return;
        const t0 = a.currentTime, o = a.createOscillator(), g = a.createGain();
        o.type = 'square'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.005); g.gain.setValueAtTime(gain, t0 + ms / 1000 - 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
        o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + ms / 1000 + 0.02);
      } catch { /* 音が出せない環境 */ }
    };
    const toneOn = () => {
      if (tone.current) return;
      try {
        const a = ac(); if (!a) return;
        const o = a.createOscillator(), g = a.createGain();
        o.type = 'square'; o.frequency.value = 1000;
        g.gain.setValueAtTime(0.0001, a.currentTime); g.gain.exponentialRampToValueAtTime(0.05, a.currentTime + 0.03);
        o.connect(g).connect(a.destination); o.start();
        tone.current = { o, g };
      } catch { /* 音が出せない環境 */ }
    };
    const toneOff = () => {
      const t = tone.current; if (!t || !ctx.current) return;
      tone.current = null;
      try { const now = ctx.current.currentTime; t.g.gain.setValueAtTime(t.g.gain.value, now); t.g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05); t.o.stop(now + 0.08); } catch { /* 無視 */ }
    };
    if (!on) { toneOff(); return; }
    const id = setInterval(() => {
      const a = engine.ablation.active;
      const now = performance.now();
      if (a?.energy === 'rf') toneOn(); else toneOff();
      if (a?.energy === 'cryo' && now - lastBeep.current >= 2000) { lastBeep.current = now; beep(440, 160); }
      if (!a && engine.lesions.length > lastLesions.current && engine.lesions[engine.lesions.length - 1]?.energy === 'pfa') beep(660, 180, 0.1);
      lastLesions.current = engine.lesions.length;
    }, 100);
    return () => { clearInterval(id); toneOff(); };
  }, [on, engine]);
  useEffect(() => () => { void ctx.current?.close().catch(() => {}); ctx.current = null; }, []);
  return null;
}
