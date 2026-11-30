import React, { useRef, useState } from 'react';
import { Maximize2, Trash2 } from 'lucide-react';
import type { TextOverlayAnimation, TextOverlayItem } from '../types/studio';

interface TextOverlayLayerProps {
  items: TextOverlayItem[];
  currentTime: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onUpdateItem: (id: string, patch: Partial<TextOverlayItem>) => void;
  onDeleteItem: (id: string) => void;
  previewWidthPx: number;
  previewHeightPx: number;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = Number.parseInt(full.slice(0, 2), 16) || 0;
  const g = Number.parseInt(full.slice(2, 4), 16) || 0;
  const b = Number.parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

const TEXT_ANIM_CLASS: Record<TextOverlayAnimation, string> = {
  none: '',
  fade: 'anim-fade',
  pop: 'anim-pop-elastic',
  'slide-up': 'anim-slide-up',
  'slide-down': 'anim-slide-down',
  'zoom-in': 'anim-punch-zoom',
  bounce: 'anim-bounce',
  typewriter: '',
  'blur-reveal': 'anim-blur-reveal',
  glitch: 'anim-neon-flicker',
  glow: 'anim-glow-beat',
};

export const TextOverlayLayer: React.FC<TextOverlayLayerProps> = ({
  items,
  currentTime,
  selectedId,
  onSelect,
  onUpdateItem,
  onDeleteItem,
  previewWidthPx,
  previewHeightPx,
}) => {
  const [snapGuide, setSnapGuide] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });

  // Active pointers per overlay for 1-finger drag + 2-finger pinch scale/rotate
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    id: string;
    mode: 'drag' | 'pinch' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origScale: number;
    origRotation: number;
    startDist: number;
    startAngle: number;
  } | null>(null);

  const visibleItems = items.filter(
    (item) => currentTime >= item.start - 0.02 && currentTime <= item.end + 0.02
  );

  if (visibleItems.length === 0) return null;

  const scaleFactor = Math.max(0.24, Math.min(previewWidthPx, previewHeightPx) / 1080);

  const handleOverlayPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    item: TextOverlayItem
  ) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();
    onSelect(item.id);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) * (180 / Math.PI);
      gestureRef.current = {
        id: item.id,
        mode: 'pinch',
        startX: (pts[0].x + pts[1].x) / 2,
        startY: (pts[0].y + pts[1].y) / 2,
        origX: item.x,
        origY: item.y,
        origScale: item.scale,
        origRotation: item.rotation,
        startDist: Math.max(12, dist),
        startAngle: angle,
      };
    } else {
      gestureRef.current = {
        id: item.id,
        mode: 'drag',
        startX: e.clientX,
        startY: e.clientY,
        origX: item.x,
        origY: item.y,
        origScale: item.scale,
        origRotation: item.rotation,
        startDist: 0,
        startAngle: 0,
      };
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g) return;
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    e.stopPropagation();

    if (g.mode === 'pinch' && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) * (180 / Math.PI);
      const nextScale = Math.max(
        0.4,
        Math.min(3.5, Math.round(g.origScale * (dist / g.startDist) * 100) / 100)
      );
      let nextRot = Math.round(g.origRotation + (angle - g.startAngle));
      if (Math.abs(nextRot) < 5) nextRot = 0;
      nextRot = Math.max(-180, Math.min(180, nextRot));
      onUpdateItem(g.id, { scale: nextScale, rotation: nextRot });
      return;
    }

    if (g.mode === 'resize') {
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      const delta = (dx + dy) / 110;
      const nextScale = Math.max(
        0.4,
        Math.min(3.5, Math.round((g.origScale + delta) * 100) / 100)
      );
      onUpdateItem(g.id, { scale: nextScale });
      return;
    }

    if (g.mode === 'drag') {
      const dxPct = ((e.clientX - g.startX) / Math.max(80, previewWidthPx)) * 100;
      const dyPct = ((e.clientY - g.startY) / Math.max(80, previewHeightPx)) * 100;
      let nextX = Math.max(6, Math.min(94, g.origX + dxPct));
      let nextY = Math.max(6, Math.min(94, g.origY + dyPct));

      const snapX = Math.abs(nextX - 50) < 2.2;
      const snapY = Math.abs(nextY - 50) < 2.2;
      if (snapX) nextX = 50;
      if (snapY) nextY = 50;
      setSnapGuide({ x: snapX, y: snapY });

      onUpdateItem(g.id, {
        x: Math.round(nextX * 10) / 10,
        y: Math.round(nextY * 10) / 10,
      });
    }
  };

  const handleOverlayPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) {
      gestureRef.current = null;
      setSnapGuide({ x: false, y: false });
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleResizeHandleDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    item: TextOverlayItem
  ) => {
    e.stopPropagation();
    onSelect(item.id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    gestureRef.current = {
      id: item.id,
      mode: 'resize',
      startX: e.clientX,
      startY: e.clientY,
      origX: item.x,
      origY: item.y,
      origScale: item.scale,
      origRotation: item.rotation,
      startDist: 0,
      startAngle: 0,
    };
  };

  return (
    <div
      data-testid="text-overlay-layer"
      className="pointer-events-none absolute inset-0 z-25 overflow-hidden"
    >
      {/* Subtle Center Alignment Snap Guides while dragging */}
      {snapGuide.x && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 w-[1px] -translate-x-1/2 bg-[#0A84FF]/80"
        />
      )}
      {snapGuide.y && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 h-[1px] -translate-y-1/2 bg-[#0A84FF]/80"
        />
      )}

      {visibleItems.map((item) => {
        const isSelected = selectedId === item.id;
        const computedFontSize = Math.max(10, item.fontSize * scaleFactor);
        const displayRaw = item.uppercase ? item.text.toUpperCase() : item.text;

        let displayText = displayRaw;
        if (item.animation === 'typewriter') {
          const elapsed = Math.max(0, currentTime - item.start);
          const revealDur = Math.min(1.6, Math.max(0.4, (item.end - item.start) * 0.6));
          const chars = Math.max(1, Math.ceil((elapsed / revealDur) * displayRaw.length));
          displayText = displayRaw.slice(0, chars);
        }

        const animClass = TEXT_ANIM_CLASS[item.animation] || '';

        return (
          <div
            key={item.id}
            data-testid={`text-overlay-item-${item.id}`}
            data-x={item.x.toFixed(1)}
            data-y={item.y.toFixed(1)}
            data-scale={item.scale.toFixed(2)}
            onPointerDown={(e) => handleOverlayPointerDown(e, item)}
            onPointerMove={handleOverlayPointerMove}
            onPointerUp={handleOverlayPointerUp}
            onPointerCancel={handleOverlayPointerUp}
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
              transform: `translate(-50%, -50%) scale(${item.scale}) rotate(${item.rotation}deg)`,
              opacity: item.opacity,
              maxWidth: '90%',
            }}
            className={`pointer-events-auto absolute select-none touch-none cursor-grab active:cursor-grabbing ${
              isSelected
                ? 'rounded-xl ring-2 ring-[#0A84FF] ring-offset-2 ring-offset-black/20'
                : 'hover:ring-1 hover:ring-white/40 rounded-xl'
            }`}
          >
            <div
              key={`${item.id}-${item.animation}`}
              className={`whitespace-pre-wrap break-words rounded-lg ${animClass}`}
              style={{
                fontFamily: item.fontFamily,
                fontWeight: item.fontWeight,
                fontSize: `${computedFontSize}px`,
                lineHeight: 1.15,
                color: item.color,
                textAlign: item.align,
                backgroundColor:
                  item.bgOpacity > 0.01 ? hexToRgba(item.bgColor, item.bgOpacity) : 'transparent',
                padding:
                  item.bgOpacity > 0.01
                    ? `${Math.max(3, 10 * scaleFactor)}px ${Math.max(6, 18 * scaleFactor)}px`
                    : `${Math.max(2, 4 * scaleFactor)}px ${Math.max(4, 6 * scaleFactor)}px`,
                WebkitTextStroke:
                  item.strokeWidth > 0
                    ? `${Math.max(0.5, item.strokeWidth * scaleFactor)}px ${item.strokeColor}`
                    : undefined,
                textShadow:
                  item.bgOpacity <= 0.05
                    ? '0 2px 10px rgba(0,0,0,0.75)'
                    : '0 1px 4px rgba(0,0,0,0.35)',
              }}
            >
              {displayText || 'Text'}
            </div>

            {/* Selected Manipulation Handles (Resize + Quick Delete) */}
            {isSelected && (
              <>
                <button
                  type="button"
                  aria-label="Delete text overlay"
                  title="Delete text"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteItem(item.id);
                  }}
                  style={{ transform: `scale(${1 / Math.max(0.5, item.scale)})` }}
                  className="absolute -left-3 -top-3 flex h-6 w-6 items-center justify-center rounded-full bg-[#FF3B30] text-white shadow-md hover:brightness-110 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>

                <button
                  type="button"
                  data-testid={`text-resize-handle-${item.id}`}
                  aria-label="Drag to resize text overlay"
                  title="Drag to scale text"
                  onPointerDown={(e) => handleResizeHandleDown(e, item)}
                  onPointerMove={(e) => handleOverlayPointerMove(e as unknown as React.PointerEvent<HTMLDivElement>)}
                  onPointerUp={(e) => handleOverlayPointerUp(e as unknown as React.PointerEvent<HTMLDivElement>)}
                  style={{ transform: `scale(${1 / Math.max(0.5, item.scale)})` }}
                  className="absolute -bottom-3 -right-3 flex h-6 w-6 items-center justify-center rounded-full bg-[#0A84FF] text-white shadow-md cursor-nwse-resize"
                >
                  <Maximize2 className="h-3 w-3" />
                </button>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
