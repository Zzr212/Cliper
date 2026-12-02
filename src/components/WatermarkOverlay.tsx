import React, { useRef, useState } from 'react';
import { Maximize2, Trash2 } from 'lucide-react';
import type { WatermarkSettings } from '../types/studio';
import { ClipStudioLogo } from './ClipStudioLogo';

interface WatermarkOverlayProps {
  watermark: WatermarkSettings;
  stageWidth: number;
  selected: boolean;
  onSelect: () => void;
  onChange: (patch: Partial<WatermarkSettings>) => void;
  onDelete: () => void;
}

export const WatermarkOverlay: React.FC<WatermarkOverlayProps> = ({
  watermark,
  stageWidth,
  selected,
  onSelect,
  onChange,
  onDelete,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [snapV, setSnapV] = useState(false);
  const [snapH, setSnapH] = useState(false);

  if (!watermark.enabled) return null;

  const widthScale = Math.max(0.45, Math.min(1.6, stageWidth / 340));
  const logoSize = Math.round(19 * widthScale * watermark.scale);
  const fontSize = Math.round(12.5 * widthScale * watermark.scale);

  const startDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button[data-wm-handle="true"]')) return;
    e.stopPropagation();
    onSelect();

    const parent = hostRef.current?.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = watermark.x;
    const origY = watermark.y;

    const onMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startClientX) / Math.max(1, rect.width)) * 100;
      const dyPct = ((ev.clientY - startClientY) / Math.max(1, rect.height)) * 100;
      let nextX = Math.max(8, Math.min(92, origX + dxPct));
      let nextY = Math.max(6, Math.min(94, origY + dyPct));

      const isNearCenterX = Math.abs(nextX - 50) < 2.2;
      const isNearCenterY = Math.abs(nextY - 50) < 2.2;
      if (isNearCenterX) nextX = 50;
      if (isNearCenterY) nextY = 50;
      setSnapV(isNearCenterX);
      setSnapH(isNearCenterY);

      onChange({
        x: Math.round(nextX * 10) / 10,
        y: Math.round(nextY * 10) / 10,
      });
    };

    const onUp = () => {
      setSnapV(false);
      setSnapH(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResize = (e: React.PointerEvent) => {
    e.stopPropagation();
    onSelect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origScale = watermark.scale;

    const onMove = (ev: PointerEvent) => {
      const delta = (ev.clientX - startX + (ev.clientY - startY)) / 140;
      const nextScale = Math.max(0.5, Math.min(2.4, origScale + delta));
      onChange({ scale: Math.round(nextScale * 100) / 100 });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <>
      {snapV && (
        <div className="pointer-events-none absolute inset-y-0 left-1/2 z-30 w-px -translate-x-1/2 bg-[#0A84FF]/80" />
      )}
      {snapH && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-30 h-px -translate-y-1/2 bg-[#0A84FF]/80" />
      )}

      <div
        ref={hostRef}
        data-testid="frame-watermark"
        onPointerDown={startDrag}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        style={{
          left: `${watermark.x}%`,
          top: `${watermark.y}%`,
          transform: 'translate(-50%, -50%)',
        }}
        className={`absolute z-[28] select-none touch-none transition-shadow ${
          selected
            ? 'rounded-xl border border-dashed border-[#0A84FF] bg-black/25 px-2.5 py-1.5 shadow-[0_0_0_2px_rgba(10,132,255,0.28)] cursor-grab active:cursor-grabbing'
            : 'px-1.5 py-1 hover:opacity-100 cursor-pointer'
        }`}
        title="Click to move, resize, or remove watermark"
      >
        <div className="flex items-center gap-1.5">
          <ClipStudioLogo size={logoSize} animateColors={true} className="shrink-0" />
          <span
            className="font-ui font-bold tracking-tight text-white drop-shadow-[0_1px_8px_rgba(0,0,0,0.75)] whitespace-nowrap"
            style={{ fontSize: `${fontSize}px`, lineHeight: 1 }}
          >
            ClipStudio
          </span>
        </div>

        {selected && (
          <>
            {/* Top-right Delete Watermark Button */}
            <button
              type="button"
              data-wm-handle="true"
              data-testid="watermark-delete-btn"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              aria-label="Delete watermark"
              title="Remove watermark"
              className="absolute -right-2.5 -top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#FF3B30] text-white shadow-md hover:brightness-110 cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
            </button>

            {/* Bottom-right Resize Handle */}
            <button
              type="button"
              data-wm-handle="true"
              data-testid="watermark-resize-handle"
              onPointerDown={startResize}
              aria-label="Resize watermark"
              title="Drag to resize watermark"
              className="absolute -bottom-2.5 -right-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#0071E3] text-white shadow-md cursor-nwse-resize"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          </>
        )}
      </div>
    </>
  );
};
