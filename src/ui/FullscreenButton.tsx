import { useEffect, useState } from 'react';

/**
 * 全画面の切り替え（起動画面の「全画面ではじめる」を使わずに始めた後でも、いつでも全画面にできる・戻せる）。
 * ブラウザが全画面を許さない所（埋め込みで許可がない等）ではボタンを出さない
 */
export function FullscreenButton() {
  const [on, setOn] = useState(false);
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setOk(typeof document !== 'undefined' && !!document.fullscreenEnabled);
    const sync = () => setOn(!!document.fullscreenElement);
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  if (!ok) return null;
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen().catch(() => {});
  };
  return (
    <button type="button" title={on ? '全画面をやめる（Esc でも）' : '全画面にする'} onClick={toggle}>
      {on ? '全画面をやめる' : '全画面'}
    </button>
  );
}
