import { useRef } from 'react';
import { Volume2, VolumeX, Palette, X, Check, ArrowUpCircle, Layers } from 'lucide-react';
import { UI_THEMES } from '../game/catalog';
import { BatchShortageMode, UiTheme } from '../game/types';
import { useModalPresence } from './GameModals';

interface SettingsContentProps {
  volume: number;
  muted: boolean;
  theme: UiTheme;
  playerColor: string;
  defaultAutoUpgradeHq: boolean;
  batchShortageMode: BatchShortageMode;
  onChangeVolume: (v: number) => void;
  onToggleMute: () => void;
  onChangeTheme: (t: UiTheme) => void;
  onChangeDefaultAutoUpgradeHq: (enabled: boolean) => void;
  onChangeBatchShortageMode: (mode: BatchShortageMode) => void;
}

const BATCH_SHORTAGE_OPTIONS: {
  id: BatchShortageMode;
  label: string;
  hint: string;
}[] = [
  {
    id: 'queue',
    label: 'В очередь',
    hint: 'Купить доступных и добрать до 5 в очередь',
  },
  {
    id: 'affordable',
    label: 'На сколько хватает',
    hint: 'Нанять сразу доступных (без очереди)',
  },
  {
    id: 'cancel',
    label: 'Отменить',
    hint: 'Отменить покупку, если не хватает на все 5',
  },
];

export function SettingsContent({
  volume,
  muted,
  theme,
  playerColor,
  defaultAutoUpgradeHq,
  batchShortageMode,
  onChangeVolume,
  onToggleMute,
  onChangeTheme,
  onChangeDefaultAutoUpgradeHq,
  onChangeBatchShortageMode,
}: SettingsContentProps) {
  const palette = UI_THEMES[theme];
  const themeOrder: UiTheme[] = ['light', 'dark', 'night', 'ocean'];
  const volumePresets = [0, 25, 50, 75, 100];
  const effectiveVolume = muted ? 0 : volume;

  return (
    <div className="flex flex-col gap-3.5">
      {/* Sound Volume & Presets */}
      <div
        className="rounded-xl p-3.5 border flex flex-col gap-3"
        style={{ backgroundColor: palette.panelSubBg, borderColor: palette.panelBorder }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
              className="w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-transform active:scale-95"
              style={{
                backgroundColor: palette.panelBg,
                borderColor: palette.panelBorder,
                color: palette.textPrimary,
              }}
            >
              {effectiveVolume === 0 ? (
                <VolumeX className="w-4 h-4 text-[#DC2626]" />
              ) : (
                <Volume2 className="w-4 h-4" style={{ color: playerColor }} />
              )}
            </button>
            <div>
              <div>Звуковая система</div>
              <div className="text-[11px] font-normal" style={{ color: palette.textMuted }}>
                {muted ? 'Звук отключён' : 'Эффекты боя и интерфейса'}
              </div>
            </div>
          </div>
          <span
            className="font-mono-tabular text-sm font-bold px-2 py-1 rounded-md"
            style={{ backgroundColor: palette.panelBg }}
          >
            {effectiveVolume}%
          </span>
        </div>

        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={effectiveVolume}
          aria-label="Громкость звука"
          onChange={(e) => onChangeVolume(Number(e.target.value))}
          style={{ accentColor: playerColor }}
          className="w-full h-2 cursor-pointer"
        />

        <div className="grid grid-cols-5 gap-1.5">
          {volumePresets.map((preset) => {
            const active = effectiveVolume === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeVolume(preset)}
                style={
                  active
                    ? { backgroundColor: playerColor, color: '#FFFFFF', borderColor: playerColor }
                    : {
                        backgroundColor: palette.panelBg,
                        color: palette.textMuted,
                        borderColor: palette.panelBorder,
                      }
                }
                className="py-1 rounded-md border font-mono-tabular text-[11px] font-semibold transition-all cursor-pointer hover:opacity-90"
              >
                {preset}%
              </button>
            );
          })}
        </div>
      </div>

      {/* Auto-Upgrade HQ Default Toggle */}
      <div
        className="rounded-xl p-3 border flex items-center justify-between gap-3 transition-colors duration-300"
        style={{
          backgroundColor: palette.panelSubBg,
          borderColor: defaultAutoUpgradeHq ? '#E5B55C' : palette.panelBorder,
          boxShadow: defaultAutoUpgradeHq
            ? '0 6px 16px rgba(201, 150, 59, 0.14)'
            : undefined,
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors duration-300"
            style={{
              backgroundColor: defaultAutoUpgradeHq ? playerColor : palette.panelBg,
              borderColor: defaultAutoUpgradeHq ? '#E5B55C' : palette.panelBorder,
              color: defaultAutoUpgradeHq ? '#FFFFFF' : palette.textMuted,
            }}
          >
            <ArrowUpCircle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold leading-snug">
              Автоулучшение штаба по умолчанию
            </div>
            <div className="text-[11px] leading-snug mt-0.5" style={{ color: palette.textMuted }}>
              Включать во всех новых боях (клавиша M)
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={defaultAutoUpgradeHq}
          data-testid="settings-auto-upgrade-toggle"
          onClick={() => onChangeDefaultAutoUpgradeHq(!defaultAutoUpgradeHq)}
          style={
            defaultAutoUpgradeHq
              ? {
                  backgroundColor: playerColor,
                  borderColor: '#E5B55C',
                  color: '#FFFFFF',
                  boxShadow: `0 4px 12px ${playerColor}44`,
                }
              : {
                  backgroundColor: palette.panelBg,
                  borderColor: palette.panelBorder,
                  color: palette.textMuted,
                }
          }
          className="px-3 py-1.5 rounded-lg border font-mono-tabular text-[11px] font-bold shrink-0 cursor-pointer transition-all duration-200 hover:brightness-105 active:scale-95"
        >
          {defaultAutoUpgradeHq ? 'ВКЛ' : 'ВЫКЛ'}
        </button>
      </div>

      {/* Shift + Batch (×5) Shortage Behavior */}
      <div
        className="rounded-xl p-3 border flex flex-col gap-2"
        style={{ backgroundColor: palette.panelSubBg, borderColor: palette.panelBorder }}
      >
        <div className="flex items-center gap-2 text-xs font-bold">
          <div
            className="w-7 h-7 rounded-lg border flex items-center justify-center shrink-0"
            style={{
              backgroundColor: palette.panelBg,
              borderColor: palette.panelBorder,
              color: playerColor,
            }}
          >
            <Layers className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="leading-snug">Массовый наём (Shift ×5) при нехватке золота</div>
            <div className="text-[10.5px] font-normal leading-snug" style={{ color: palette.textMuted }}>
              {BATCH_SHORTAGE_OPTIONS.find((o) => o.id === batchShortageMode)?.hint}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {BATCH_SHORTAGE_OPTIONS.map((opt) => {
            const active = batchShortageMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`settings-batch-shortage-${opt.id}`}
                onClick={() => onChangeBatchShortageMode(opt.id)}
                title={opt.hint}
                style={
                  active
                    ? {
                        backgroundColor: playerColor,
                        borderColor: '#E5B55C',
                        color: '#FFFFFF',
                        boxShadow: `0 4px 12px ${playerColor}40`,
                      }
                    : {
                        backgroundColor: palette.panelBg,
                        borderColor: palette.panelBorder,
                        color: palette.textPrimary,
                      }
                }
                className="px-2 py-1.5 rounded-lg border text-[11px] font-semibold leading-tight text-center transition-all duration-200 cursor-pointer hover:brightness-105 active:scale-[0.97]"
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* UI Theme Selector (4 Themes with Tactical Map Swatch) */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs font-bold">
          <span className="inline-flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5" style={{ color: playerColor }} />
            <span>Оформление карты и интерфейса</span>
          </span>
          <span className="text-[11px] font-normal" style={{ color: palette.textMuted }}>
            {palette.label}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {themeOrder.map((tId) => {
            const t = UI_THEMES[tId];
            const active = theme === tId;
            return (
              <button
                key={tId}
                type="button"
                onClick={() => onChangeTheme(tId)}
                style={{
                  backgroundColor: t.panelBg,
                  color: t.textPrimary,
                  borderColor: active ? playerColor : palette.panelBorder,
                  boxShadow: active ? `0 0 0 2px ${playerColor}` : undefined,
                }}
                className="rounded-xl border p-2.5 text-left transition-all cursor-pointer flex items-center justify-between gap-2 hover:scale-[1.01]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-8 h-8 rounded-lg border shrink-0 relative overflow-hidden flex items-center justify-center"
                    style={{ backgroundColor: t.ocean, borderColor: t.coastStroke }}
                  >
                    <div
                      className="w-4 h-4 rounded-sm rotate-12 border"
                      style={{ backgroundColor: t.land, borderColor: t.coastStroke }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{t.label}</div>
                    <div className="text-[10px] truncate" style={{ color: t.textMuted }}>
                      {t.isDark ? 'Тёмная палитра' : 'Светлая палитра'}
                    </div>
                  </div>
                </div>
                {active && <Check className="w-4 h-4 shrink-0" style={{ color: playerColor }} />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface SettingsModalProps extends SettingsContentProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({
  open,
  volume,
  muted,
  theme,
  playerColor,
  defaultAutoUpgradeHq,
  batchShortageMode,
  onChangeVolume,
  onToggleMute,
  onChangeTheme,
  onChangeDefaultAutoUpgradeHq,
  onChangeBatchShortageMode,
  onClose,
}: SettingsModalProps) {
  const palette = UI_THEMES[theme];
  const { mounted, closing } = useModalPresence(open, 220);
  const backdropDownRef = useRef(false);

  if (!mounted) return null;

  return (
    <div
      data-testid="settings-modal-backdrop"
      onMouseDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropDownRef.current && e.target === e.currentTarget && !closing) {
          onClose();
        }
        backdropDownRef.current = false;
      }}
      className={`fixed inset-0 z-40 flex items-center justify-center bg-[#090D16]/60 backdrop-blur-[2px] p-4 ${
        closing ? 'modal-backdrop-leave pointer-events-none' : 'modal-backdrop-enter'
      }`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Настройки"
        data-testid="settings-modal-dialog"
        style={{
          backgroundColor: palette.panelBg,
          borderColor: palette.panelBorder,
          color: palette.textPrimary,
        }}
        className={`w-full max-w-md max-h-[92vh] overflow-y-auto menu-scroll-y border rounded-xl p-5 sm:p-6 shadow-2xl flex flex-col gap-4 ${
          closing ? 'modal-dialog-leave' : 'modal-dialog-enter'
        }`}
      >
        <div
          className="flex items-center justify-between pb-3 border-b"
          style={{ borderColor: palette.panelBorder }}
        >
          <div>
            <h2 className="font-display text-2xl font-bold leading-none">
              НАСТРОЙКИ
            </h2>
            <p className="text-xs mt-1" style={{ color: palette.textMuted }}>
              Звук, управление наймом и оформление
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройки"
            style={{ backgroundColor: palette.panelSubBg, color: palette.textPrimary }}
            className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer hover:brightness-95 active:scale-95 transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <SettingsContent
          volume={volume}
          muted={muted}
          theme={theme}
          playerColor={playerColor}
          defaultAutoUpgradeHq={defaultAutoUpgradeHq}
          batchShortageMode={batchShortageMode}
          onChangeVolume={onChangeVolume}
          onToggleMute={onToggleMute}
          onChangeTheme={onChangeTheme}
          onChangeDefaultAutoUpgradeHq={onChangeDefaultAutoUpgradeHq}
          onChangeBatchShortageMode={onChangeBatchShortageMode}
        />

        <button
          type="button"
          onClick={onClose}
          style={{ backgroundColor: playerColor }}
          className="w-full py-2.5 px-4 rounded-lg text-white text-sm font-semibold cursor-pointer hover:brightness-110 active:scale-[0.98] transition-all shrink-0"
        >
          Готово
        </button>
      </div>
    </div>
  );
}
