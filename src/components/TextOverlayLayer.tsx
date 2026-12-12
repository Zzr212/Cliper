import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Trash2 } from 'lucide-react';
import type { TextOverlayItem } from '../types/studio';
import {
  computeTextMotionFrame,
  getTextFillVisualSpec,
  type PerLetterMotion,
} from '../utils/textMotionEngine';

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

function buildExtrudeShadow(depthPx: number, color: string): string {
  const steps = Math.max(3, Math.min(8, Math.round(depthPx)));
  const parts: string[] = [];
  for (let i = 1; i <= steps; i++) {
    parts.push(`${i}px ${i}px 0 ${color}`);
  }
  parts.push(`0 ${steps + 4}px ${steps * 2 + 8}px rgba(0,0,0,0.6)`);
  return parts.join(', ');
}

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
  const [previewClockSec, setPreviewClockSec] = useState<number>(0);

  // Detect whether video timeline is actively playing vs paused so animations
  // stay alive & replay smoothly when editing while paused, and stay frame-locked during playback.
  const lastTimeRef = useRef<{ t: number; ts: number }>({ t: currentTime, ts: performance.now() });
  const [isTimelineAdvancing, setIsTimelineAdvancing] = useState(false);
  const previewStartTsRef = useRef<number>(performance.now());

  const visibleItems = useMemo(
    () => items.filter((item) => currentTime >= item.start - 0.02 && currentTime <= item.end + 0.02),
    [items, currentTime]
  );

  // Key that resets the paused live preview clock whenever user edits animation/style/text
  const motionConfigSignature = useMemo(
    () =>
      visibleItems
        .map(
          (i) =>
            `${i.id}:${i.animation}:${i.animationDuration ?? 1.2}:${i.animationLoop ?? true}:${i.text.length}`
        )
        .join('|'),
    [visibleItems]
  );

  useEffect(() => {
    const now = performance.now();
    const dt = Math.abs(currentTime - lastTimeRef.current.t);
    const wallDt = now - lastTimeRef.current.ts;
    lastTimeRef.current = { t: currentTime, ts: now };

    if (dt > 0.002 && wallDt < 250) {
      setIsTimelineAdvancing(true);
      const timer = window.setTimeout(() => {
        setIsTimelineAdvancing(false);
        previewStartTsRef.current = performance.now();
      }, 240);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [currentTime]);

  // Reset preview clock to 0 whenever the user changes an animation or text while paused
  useEffect(() => {
    previewStartTsRef.current = performance.now();
    setPreviewClockSec(0);
  }, [motionConfigSignature, selectedId]);

  // Run 60fps local animation loop when paused and any visible item has an animation
  const hasAnimatedVisible = visibleItems.some((item) => item.animation !== 'none');
  useEffect(() => {
    if (!hasAnimatedVisible || isTimelineAdvancing) return;

    let rafId = 0;
    const tick = (now: number) => {
      const elapsed = Math.max(0, (now - previewStartTsRef.current) / 1000);
      setPreviewClockSec(elapsed);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [hasAnimatedVisible, isTimelineAdvancing, motionConfigSignature]);

  // Listen for explicit "Replay Motion" events from TextOverlayPanel
  useEffect(() => {
    const onReplay = () => {
      previewStartTsRef.current = performance.now();
      setPreviewClockSec(0);
    };
    window.addEventListener('clipstudio:replay-text-motion', onReplay);
    return () => window.removeEventListener('clipstudio:replay-text-motion', onReplay);
  }, []);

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
        const elapsed = isTimelineAdvancing
          ? Math.max(0, currentTime - item.start)
          : previewClockSec;

        const motion = computeTextMotionFrame(item, elapsed, scaleFactor);
        const fillSpec = getTextFillVisualSpec(item);
        const { fillStyle, palette, effectiveStrokeWidth, effectiveStrokeColor } = fillSpec;

        const letterSpacingEm = (item.letterSpacing ?? 0) + motion.letterSpacingDeltaEm;
        const radiusPx = Math.round((item.borderRadius ?? 12) * scaleFactor);
        const shadowStrength = item.shadowIntensity ?? 1;
        const strokePx = effectiveStrokeWidth > 0 ? Math.max(0.7, effectiveStrokeWidth * scaleFactor) : 0;

        // Build letter-fill styling for the foreground text
        const gradientCss =
          fillStyle === 'chrome-metal'
            ? 'linear-gradient(180deg, #FFFFFF 0%, #CBD5E1 28%, #475569 52%, #F8FAFC 76%, #94A3B8 100%)'
            : `linear-gradient(125deg, ${palette.join(', ')})`;

        const isGradientFill = fillStyle === 'multi-gradient' || fillStyle === 'chrome-metal';
        const isHollow = fillStyle === 'hollow-outline' || fillStyle === 'neon-hollow';
        const isFrosted = fillStyle === 'frosted-glass';
        const isMultiLetter = fillStyle === 'multi-letter';
        const isExtrude3d = fillStyle === 'extrude-3d';

        const computedTextShadow = isExtrude3d
          ? buildExtrudeShadow(Math.max(4, 7 * scaleFactor), item.strokeColor && item.strokeColor !== '#000000' ? item.strokeColor : '#0F172A')
          : fillStyle === 'neon-hollow'
          ? `0 0 ${Math.round(8 * scaleFactor)}px ${effectiveStrokeColor}, 0 0 ${Math.round(20 * scaleFactor)}px ${effectiveStrokeColor}`
          : isGradientFill || isHollow
          ? 'none'
          : shadowStrength > 0.05
          ? `0 ${Math.round(2 * shadowStrength)}px ${Math.round(12 * shadowStrength)}px rgba(0,0,0,${Math.min(
              0.92,
              0.55 * shadowStrength
            )})`
          : 'none';

        const filterParts: string[] = [];
        if (motion.blurPx > 0.15) filterParts.push(`blur(${motion.blurPx.toFixed(1)}px)`);
        if (motion.glowStrength > 0.05) {
          const glowPx = Math.round(18 * motion.glowStrength * scaleFactor + 4);
          filterParts.push(`drop-shadow(0 0 ${glowPx}px ${hexToRgba(item.color || '#FFFFFF', 0.9)})`);
        }
        if (fillStyle === 'neon-hollow') {
          filterParts.push(
            `drop-shadow(0 0 ${Math.round(6 * scaleFactor + 2)}px ${effectiveStrokeColor})`,
            `drop-shadow(0 0 ${Math.round(16 * scaleFactor + 4)}px ${effectiveStrokeColor})`
          );
        } else if ((isGradientFill || isHollow) && shadowStrength > 0.05) {
          filterParts.push(
            `drop-shadow(0 ${Math.round(2 * shadowStrength)}px ${Math.round(10 * shadowStrength)}px rgba(0,0,0,${Math.min(
              0.85,
              0.55 * shadowStrength
            )}))`
          );
        }

        const motionTransform = [
          `translate3d(${motion.dxPx.toFixed(1)}px, ${motion.dyPx.toFixed(1)}px, 0)`,
          `scale(${motion.scaleX.toFixed(3)}, ${motion.scaleY.toFixed(3)})`,
          motion.skewXDeg !== 0 ? `skewX(${motion.skewXDeg.toFixed(1)}deg)` : '',
          motion.rotateYDeg !== 0 ? `perspective(600px) rotateY(${motion.rotateYDeg.toFixed(1)}deg)` : '',
        ]
          .filter(Boolean)
          .join(' ');

        const clipPathStyle =
          item.animation === 'split-reveal' && motion.clipRevealPct < 100
            ? `inset(0 ${(100 - motion.clipRevealPct) / 2}% 0 ${(100 - motion.clipRevealPct) / 2}%)`
            : undefined;

        const baseTextStyle: React.CSSProperties = {
          fontFamily: item.fontFamily,
          fontWeight: item.fontWeight,
          fontSize: `${computedFontSize}px`,
          letterSpacing: `${letterSpacingEm}em`,
          lineHeight: 1.15,
          textAlign: item.align,
          WebkitTextStroke:
            strokePx > 0 ? `${strokePx.toFixed(2)}px ${effectiveStrokeColor}` : undefined,
          paintOrder: 'stroke fill',
          textShadow: computedTextShadow,
          ...(isHollow
            ? { color: 'transparent', WebkitTextFillColor: 'transparent' }
            : isFrosted
            ? {
                color: hexToRgba(item.color || '#FFFFFF', 0.24),
                WebkitTextFillColor: hexToRgba(item.color || '#FFFFFF', 0.24),
              }
            : isGradientFill
            ? {
                backgroundImage: gradientCss,
                WebkitBackgroundClip: 'text',
                backgroundClip: 'text',
                color: 'transparent',
                WebkitTextFillColor: 'transparent',
              }
            : { color: item.color }),
        };

        // Render text content: per-letter spans for per-letter animations OR multi-color letters
        const renderTextContent = () => {
          const needsLetterSpans = motion.usesPerLetterMotion || isMultiLetter;
          if (!needsLetterSpans) {
            return (
              <>
                {motion.displayText}
                {item.animation === 'typewriter' && motion.showCursor && (
                  <span
                    aria-hidden="true"
                    data-testid="typewriter-cursor"
                    className="inline-block align-baseline"
                    style={{
                      width: `${Math.max(2, Math.round(computedFontSize * 0.08))}px`,
                      height: '0.9em',
                      marginLeft: `${Math.max(2, Math.round(computedFontSize * 0.05))}px`,
                      backgroundColor: isHollow || isGradientFill ? effectiveStrokeColor : item.color,
                      verticalAlign: '-0.06em',
                      borderRadius: '1px',
                    }}
                  />
                )}
              </>
            );
          }

          const letterItems: PerLetterMotion[] = motion.usesPerLetterMotion
            ? motion.letters
            : Array.from(motion.displayText).map((char) => ({
                char,
                alpha: 1,
                dyPx: 0,
                scale: 1,
                rotateDeg: 0,
                highlighted: false,
              }));

          let colorIdx = 0;
          return letterItems.map((entry, idx) => {
            if (entry.char === '\n') return <br key={`br-${idx}`} />;
            const isSpace = entry.char === ' ';
            const charColor = isMultiLetter
              ? palette[colorIdx++ % palette.length]
              : item.animation === 'karaoke-sweep' && entry.highlighted
              ? '#FFE600'
              : undefined;

            const spanStyle: React.CSSProperties = {
              display: 'inline-block',
              whiteSpace: 'pre',
              opacity: entry.alpha,
              transform:
                entry.dyPx !== 0 || entry.scale !== 1 || entry.rotateDeg !== 0
                  ? `translateY(${entry.dyPx.toFixed(1)}px) scale(${entry.scale.toFixed(3)}) rotate(${entry.rotateDeg.toFixed(1)}deg)`
                  : undefined,
              ...(charColor
                ? {
                    color: charColor,
                    WebkitTextFillColor: charColor,
                  }
                : {}),
            };

            return (
              <span key={`ch-${idx}`} style={spanStyle}>
                {isSpace ? '\u00A0' : entry.char}
              </span>
            );
          });
        };

        return (
          <div
            key={item.id}
            data-testid={`text-overlay-item-${item.id}`}
            data-x={item.x.toFixed(1)}
            data-y={item.y.toFixed(1)}
            data-scale={item.scale.toFixed(2)}
            data-animation={item.animation}
            data-fill-style={fillStyle}
            data-visible-chars={motion.visibleCount}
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
              style={{
                opacity: motion.alpha,
                transform: motionTransform,
                filter: filterParts.length ? filterParts.join(' ') : undefined,
                clipPath: clipPathStyle,
                borderRadius: `${radiusPx}px`,
                backgroundColor:
                  item.bgOpacity > 0.01
                    ? hexToRgba(item.bgColor, item.bgOpacity)
                    : isFrosted
                    ? 'rgba(255, 255, 255, 0.06)'
                    : 'transparent',
                backdropFilter: isFrosted
                  ? 'blur(12px) saturate(145%)'
                  : item.bgOpacity > 0.01 && item.bgOpacity < 0.85
                  ? 'blur(6px)'
                  : undefined,
                WebkitBackdropFilter: isFrosted
                  ? 'blur(12px) saturate(145%)'
                  : item.bgOpacity > 0.01 && item.bgOpacity < 0.85
                  ? 'blur(6px)'
                  : undefined,
                border: isFrosted ? '1px solid rgba(255,255,255,0.2)' : undefined,
                padding:
                  item.bgOpacity > 0.01 || isFrosted
                    ? `${Math.max(4, 11 * scaleFactor)}px ${Math.max(8, 20 * scaleFactor)}px`
                    : `${Math.max(2, 4 * scaleFactor)}px ${Math.max(4, 6 * scaleFactor)}px`,
              }}
              className="relative whitespace-pre-wrap break-words"
            >
              {/* Frosted Glass blurred inner letterform underlay so the letter interior itself looks frosted & blurred */}
              {isFrosted && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center whitespace-pre-wrap break-words"
                  style={{
                    fontFamily: item.fontFamily,
                    fontWeight: item.fontWeight,
                    fontSize: `${computedFontSize}px`,
                    letterSpacing: `${letterSpacingEm}em`,
                    lineHeight: 1.15,
                    textAlign: item.align,
                    color: hexToRgba(item.color || '#FFFFFF', 0.62),
                    filter: `blur(${Math.max(2.5, 5.5 * scaleFactor)}px)`,
                    padding: `${Math.max(4, 11 * scaleFactor)}px ${Math.max(8, 20 * scaleFactor)}px`,
                  }}
                >
                  {motion.displayText}
                </div>
              )}

              {/* Crisp foreground text layer */}
              <div className="relative" style={baseTextStyle}>
                {renderTextContent()}
              </div>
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
                  onPointerMove={(e) =>
                    handleOverlayPointerMove(e as unknown as React.PointerEvent<HTMLDivElement>)
                  }
                  onPointerUp={(e) =>
                    handleOverlayPointerUp(e as unknown as React.PointerEvent<HTMLDivElement>)
                  }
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
