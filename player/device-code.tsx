import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@react95/core/Button';
import { Input } from '@react95/core/Input';
import { listenToShell, postToShell, shellOrigin } from './shell';
import type { Translation } from './shell';

export function useDeviceClipboard() {
  const [nativeClipboard, setNativeClipboard] = useState(false);
  useEffect(() => listenToShell(({ data }) => {
    if (data?.kind === 'cld:settings') setNativeClipboard(data.deviceClipboard === true);
  }), []);
  return nativeClipboard;
}

export function DeviceCodeField({ code, t, nativeClipboard }: { code: string; t: Translation; nativeClipboard: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const automatic = useRef<string>();
  const pending = useRef<string>();
  const [feedback, setFeedback] = useState<'copied' | 'failed'>();
  const mobile = nativeClipboard || window.matchMedia('(pointer: coarse)').matches;

  useEffect(() => listenToShell(({ data }) => {
    if (data?.kind !== 'cld:device-clipboard-result' || data.id !== pending.current) return;
    pending.current = undefined;
    setFeedback(data.copied === true ? 'copied' : 'failed');
  }), []);

  const copy = useCallback(async (manual: boolean) => {
    if (nativeClipboard && shellOrigin) {
      const id = crypto.randomUUID();
      pending.current = id;
      postToShell({ kind: 'cld:copy-device-code', id, code }, shellOrigin);
      return;
    }

    // Keep a synchronous fallback for touch browsers that require a tap.
    const field = input.current;
    if (field) {
      const previous = document.activeElement;
      field.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch { /* Clipboard may be restricted. */ }
      field.setSelectionRange(0, 0);
      if (previous instanceof HTMLElement && previous !== field) previous.focus({ preventScroll: true });
      if (copied) { setFeedback('copied'); return; }
    }
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(code);
      setFeedback('copied');
    } catch {
      if (manual) {
        field?.focus({ preventScroll: true });
        field?.select();
        setFeedback('failed');
      }
    }
  }, [code, nativeClipboard]);

  useEffect(() => {
    if (!mobile || automatic.current === code) return;
    automatic.current = code;
    void copy(false);
  }, [code, copy, mobile]);

  return <>
    <div className="device-code-row">
      <label>{t('Код устройства', 'Device code')}<Input ref={input} readOnly value={code}
        onFocus={event => event.currentTarget.select()}/></label>
      {mobile && <Button onClick={() => void copy(true)}>{t('Копировать', 'Copy')}</Button>}
    </div>
    {feedback && <p role="status">{feedback === 'copied' ? t('Код скопирован.', 'Code copied.')
      : t('Не удалось скопировать код автоматически. Код можно скопировать вручную.', 'Could not copy the code. You can copy it manually.')}</p>}
  </>;
}
