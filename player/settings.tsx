import { useEffect, useRef, useState } from 'react';
import { Button } from '@react95/core/Button';
import { Checkbox } from '@react95/core/Checkbox';
import { Dropdown } from '@react95/core/Dropdown';
import { Frame } from '@react95/core/Frame';
import { Range } from '@react95/core/Range';
import { TitleBar } from '@react95/core/TitleBar';
import type { Translation } from './shell';
import type { Music } from './api';
import { frequencies, presets } from './audio';
import type { Equalizer } from './audio';
import { MusicIcon } from './icons';
import type { PlayerTheme } from './theme';

type Props = {
  t: Translation;
  music: Music;
  theme: PlayerTheme;
  setTheme: (theme: PlayerTheme) => void;
  equalizer: Equalizer;
  setEqualizer: (value: Equalizer) => void;
  overlap: number;
  setOverlap: (value: number) => void;
  originals: boolean;
  setOriginals: (enabled: boolean) => void;
};

export function Settings({ t, music, theme, setTheme, equalizer, setEqualizer, overlap, setOverlap, originals, setOriginals }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [lessAI, setLessAI] = useState<boolean>();
  const [savingAI, setSavingAI] = useState(false);
  const [aiError, setAIError] = useState('');
  const labels = {
    flat: t('По умолчанию', 'Default'),
    bass: t('Больше баса', 'Bass boost'),
    vocals: t('Вокал', 'Vocals'),
    treble: t('Высокие частоты', 'Treble boost'),
  };
  const names = Object.keys(presets) as (keyof typeof presets)[];
  const preset = names.find(name => equalizer.preamp === 0 && presets[name].every((db, i) => equalizer.bands[i] === db));
  const custom = t('Пользовательский', 'Custom');
  const equalizerTitle = t('Эквалайзер', 'Equalizer');
  const overlapLabel = t('Наложение', 'Overlap');
  const overlapText = overlap ? `${overlap} ${t('мс', 'ms')}` : t('Выкл.', 'Off');
  const themes = { system: t('Система', 'System'), light: t('Светлая', 'Light'), dark: t('Тёмная', 'Dark') };

  useEffect(() => {
    let active = true;
    void music<{ lessAI: boolean }>('recommendations-settings').then(
      result => { if (active) setLessAI(result.lessAI); },
      () => { if (active) setAIError(t('Не удалось загрузить настройку Яндекс Музыки', 'Could not load the Yandex Music setting')); },
    );
    return () => { active = false; };
  }, [music, t]);

  async function changeAI(enabled: boolean) {
    setSavingAI(true);
    setAIError('');
    try {
      const result = await music<{ lessAI: boolean }>('recommendations-settings-set', { lessAI: enabled });
      setLessAI(result.lessAI);
    } catch {
      setAIError(t('Яндекс Музыка не сохранила настройку', 'Yandex Music could not save the setting'));
    } finally { setSavingAI(false); }
  }

  return <section className="music-settings">
    <h1>{t('Настройки', 'Settings')}</h1>
    <div className="settings-options">
      <label className="setting-row theme-setting">
        <span>{t('Тема', 'Theme')}</span>
        <Dropdown className="theme-picker" aria-label={t('Тема', 'Theme')} options={Object.values(themes)} value={themes[theme] ?? themes.system}
          onChange={event => {
            const choice = (Object.keys(themes) as PlayerTheme[]).find(key => themes[key] === event.currentTarget.value);
            if (choice) setTheme(choice);
          }}/>
      </label>
      <Button className="setting-link" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        <strong>{equalizerTitle}</strong>
        <small>{equalizer.enabled ? t('Включён', 'On') : t('Выключен', 'Off')}</small>
        <MusicIcon name="chevronRight"/>
      </Button>
      <div className="setting-row">
        <Checkbox label={t('Плавный переход между треками', 'Crossfade between tracks')} checked={overlap > 0}
          onChange={event => setOverlap(event.currentTarget.checked ? 300 : 0)}/>
        <div className="crossfade-setting">
          <label htmlFor="overlap-duration">{overlapLabel}</label>
          <Range id="overlap-duration" aria-valuetext={overlapText} min={0} max={3000} step={50} value={overlap}
            onChange={event => setOverlap(Number(event.currentTarget.value))}/>
          <output htmlFor="overlap-duration">{overlapText}</output>
        </div>
      </div>
      <div className="setting-row">
        <Checkbox label={t('Меньше ИИ', 'Less AI')} checked={lessAI ?? false} disabled={lessAI === undefined || savingAI}
          onChange={event => void changeAI(event.currentTarget.checked)}/>
        <p>{t('В рекомендациях будет реже встречаться музыка, созданная с помощью ИИ.',
          'Music created using AI will appear less often in recommendations.')}</p>
        {aiError && <p role="alert">{aiError}</p>}
      </div>
      <div className="setting-row">
        <Checkbox label={t('Оригинальные версии треков', 'Original track versions')} checked={originals}
          onChange={event => setOriginals(event.currentTarget.checked)}/>
        <p>{t('Использует каталог F_ckCensor для обхода цензуры.',
          'Uses the F_ckCensor directory to bypass censorship.')}</p>
      </div>
    </div>
    <dialog ref={dialog} className="equalizer-dialog" aria-label={equalizerTitle}>
      <Frame className="equalizer-window">
        <TitleBar active title={equalizerTitle}>
          <TitleBar.OptionsBox>
            <TitleBar.Close aria-label={t('Закрыть', 'Close')} onClick={() => dialog.current?.close()}/>
          </TitleBar.OptionsBox>
        </TitleBar>
        <div className="equalizer">
          <Checkbox autoFocus label={t('Включить эквалайзер', 'Enable equalizer')} checked={equalizer.enabled}
            onChange={event => setEqualizer({ ...equalizer, enabled: event.currentTarget.checked })}/>
          <div className="frequency-scroll">
            <div className="frequency-sliders">
              {[0, ...frequencies].map((frequency, index) => {
                const label = frequency ? `${frequency >= 1000 ? frequency / 1000 + 'k' : frequency}`
                  : t('Уровень', 'Preamp');
                const value = frequency ? equalizer.bands[index - 1] : equalizer.preamp;
                return <label key={frequency} className="frequency-slider">
                  <output>{value > 0 ? '+' : ''}{value}{frequency ? '' : ' dB'}</output>
                  <span className="frequency-track"><Range aria-label={frequency ? `${frequency} Hz` : label} aria-orientation="vertical"
                    aria-valuetext={`${value} dB`}
                    disabled={!equalizer.enabled} min={-12} max={12} step={1} value={value}
                    onChange={event => {
                      const gain = Number(event.currentTarget.value);
                      setEqualizer(frequency ? { ...equalizer, bands: equalizer.bands.map((db, band) =>
                        band === index - 1 ? gain : db) } : { ...equalizer, preamp: gain });
                    }}/></span>
                  <span>{label}</span>
                </label>;
              })}
            </div>
          </div>
          <div className="equalizer-actions">
            <Dropdown className="equalizer-preset" aria-label={t('Предустановка эквалайзера', 'Equalizer preset')} disabled={!equalizer.enabled}
              options={preset ? names.map(name => labels[name]) : [custom, ...names.map(name => labels[name])]}
              value={preset ? labels[preset] : custom} onChange={event => {
                const name = names.find(key => labels[key] === event.currentTarget.value);
                if (name) setEqualizer({ ...equalizer, preamp: 0, bands: presets[name] });
              }}/>
            <Button onClick={() => dialog.current?.close()}>{t('Готово', 'Done')}</Button>
          </div>
        </div>
      </Frame>
    </dialog>
  </section>;
}
