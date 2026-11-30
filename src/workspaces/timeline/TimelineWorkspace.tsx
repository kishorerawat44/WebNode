/**
 * Timeline workspace (§7): transport (play/pause/stop, speed), timeline
 * settings (duration, fps, loop, autoplay), a ruler with a scrubbable
 * playhead, tracks grouped by object, and keyframes that can be selected,
 * dragged (frame-snapped, one undo step), deleted and re-eased.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Clock, Diamond, Eye, EyeOff, Lock, Pause, Play, Plus, Repeat, SkipBack, Square, Trash2, Unlock } from 'lucide-react';
import type { AnimationTrack, Interpolation, ProjectDocument } from '../../core/document/types';
import { INTERPOLATIONS } from '../../core/document/types';
import { useDocumentStore } from '../../core/store/documentStore';
import { useEditorStore } from '../../core/store/editorStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { findObject } from '../../core/document/queries';
import { snapTime } from '../../core/animation/trackOps';
import { editorRuntime } from '../../runtime/editorRuntime';
import { propertiesFor, propertyDef, readProperty } from '../../runtime/properties';
import { EASING_LABELS, sampleTrack } from '../../runtime/timeline';
import { ContextMenu } from '../../ui/ContextMenu';
import { IconButton } from '../../ui/IconButton';
import { NumberField } from '../../ui/fields';
import { cn } from '../../ui/cn';
import { EmptyWorkspaceScreen } from '../empty/EmptyWorkspaceScreen';
import {
  addKeyframeAt,
  deleteSelectedKeys,
  previewMoveKeys,
  removeTrack,
  selectedKeyIds,
  setKeysInterpolation,
  setTimelineSetting,
  toggleTrack,
} from './timelineActions';

const ROW = 26;
const LEFT = 220;
const EMPTY_IDS: string[] = [];

function TimeLabel() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const write = (t: number) => {
      if (ref.current) ref.current.textContent = t.toFixed(2);
    };
    write(useEditorStore.getState().time);
    return useEditorStore.subscribe((s) => write(s.time));
  }, []);
  return <span ref={ref} className="font-mono" data-testid="timeline-time" />;
}

export function formatTrackLabel(doc: ProjectDocument, t: AnimationTrack): string {
  return `${findObject(doc, t.targetId)?.name ?? 'Missing object'} · ${propertyDef(t.property)?.label ?? t.property}`;
}

export function TimelineWorkspace() {
  const doc = useDocumentStore((s) => s.document);
  const playing = useEditorStore((s) => s.playing);
  const speed = useEditorStore((s) => s.speed);
  const setPlaying = useEditorStore((s) => s.setPlaying);
  const setSpeed = useEditorStore((s) => s.setSpeed);
  const setTime = useEditorStore((s) => s.setTime);
  const selection = useSessionStore((s) => s.selection);
  const keySel = useSessionStore((s) => (s.selection?.kind === 'keyframe' ? s.selected : EMPTY_IDS));
  const [pxPerSec, setPxPerSec] = useState(120);
  const [menu, setMenu] = useState<{ x: number; y: number; ids: string[] } | null>(null);
  const [newProp, setNewProp] = useState('position.y');
  const lane = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startX: number; ids: string[]; applied: number } | null>(null);

  const anim = doc?.animations;
  const tracks = useMemo(() => anim?.tracks ?? [], [anim]);
  const selectedObject = selection?.kind === 'object' && doc ? findObject(doc, selection.id) : undefined;
  const props = selectedObject ? propertiesFor(selectedObject) : [];

  // Playhead follows the store without re-rendering the whole timeline.
  useEffect(() => {
    const place = (t: number) => {
      if (playhead.current) playhead.current.style.transform = `translateX(${t * pxPerSec}px)`;
    };
    place(useEditorStore.getState().time);
    return useEditorStore.subscribe((s) => place(s.time));
  }, [pxPerSec]);

  if (!doc || !anim) {
    return <EmptyWorkspaceScreen icon={Clock} title="Timeline" description="Open or create a project to animate it with keyframes." />;
  }

  const width = Math.max(anim.duration * pxPerSec + 40, 400);
  const timeAt = (clientX: number) => {
    const r = lane.current?.getBoundingClientRect();
    const x = clientX - (r?.left ?? 0) + (lane.current?.scrollLeft ?? 0);
    return snapTime(x / pxPerSec, anim.fps, anim.duration);
  };

  const scrub = (e: ReactPointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setTime(timeAt(e.clientX));
    const move = (ev: PointerEvent) => setTime(timeAt(ev.clientX));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onKeyPointerDown = (e: ReactPointerEvent, keyId: string) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const session = useSessionStore.getState();
    let ids = selectedKeyIds();
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      session.toggleSelect({ kind: 'keyframe', id: keyId });
      return;
    }
    if (!ids.includes(keyId)) {
      session.select({ kind: 'keyframe', id: keyId });
      ids = [keyId];
    }
    drag.current = { startX: e.clientX, ids, applied: 0 };
    useDocumentStore.getState().beginEdit('Move keyframes');
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dt = Math.round(((ev.clientX - d.startX) / pxPerSec) * anim.fps) / anim.fps;
      if (dt !== d.applied) {
        previewMoveKeys(d.ids, dt - d.applied);
        d.applied = dt;
      }
    };
    const up = () => {
      drag.current = null;
      useDocumentStore.getState().commitEdit();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const ticks: number[] = [];
  const step = pxPerSec >= 200 ? 0.25 : pxPerSec >= 80 ? 0.5 : 1;
  for (let t = 0; t <= anim.duration + 1e-9; t += step) ticks.push(Math.round(t * 1000) / 1000);

  return (
    <div
      className="flex h-full min-h-0 flex-col outline-none"
      tabIndex={0}
      data-testid="timeline"
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).closest('input, select, textarea')) return;
        const t = useEditorStore.getState().time;
        if (e.key === ' ') setPlaying(!playing);
        else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelectedKeys();
        else if (e.key === 'Home') setTime(0);
        else if (e.key === 'ArrowRight') setTime(Math.min(anim.duration, t + 1 / anim.fps));
        else if (e.key === 'ArrowLeft') setTime(Math.max(0, t - 1 / anim.fps));
        else return;
        e.preventDefault();
      }}
    >
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border-base bg-panel px-2 text-xs">
        <IconButton label="Go to start (Home)" onClick={() => setTime(0)}>
          <SkipBack size={16} />
        </IconButton>
        <IconButton label={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={() => setPlaying(!playing)}>
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </IconButton>
        <IconButton label="Stop (rewind and reset nodes)" onClick={() => editorRuntime.resetPlayback()}>
          <Square size={14} />
        </IconButton>
        <span className="mx-1 w-24 text-text-primary">
          <TimeLabel /> / {anim.duration.toFixed(2)} s
        </span>
        <label className="flex items-center gap-1 text-text-secondary">
          Speed
          <select aria-label="Playback speed" className="rounded-control border border-border-base bg-canvas px-1 py-0.5" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {[0.25, 0.5, 1, 1.5, 2, 4].map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </label>
        <label className="ml-2 flex items-center gap-1 text-text-secondary">
          Duration
          <NumberField className="w-14" label="Duration (s)" value={anim.duration} min={0.1} max={3600} onCommit={(v) => setTimelineSetting('duration', v)} />
        </label>
        <label className="flex items-center gap-1 text-text-secondary">
          FPS
          <NumberField className="w-12" label="Frames per second" value={anim.fps} min={1} max={240} integer onCommit={(v) => setTimelineSetting('fps', v)} />
        </label>
        <IconButton label={anim.loop ? 'Loop on' : 'Loop off'} aria-pressed={anim.loop} className={cn(anim.loop && 'text-accent')} onClick={() => setTimelineSetting('loop', !anim.loop)}>
          <Repeat size={16} />
        </IconButton>
        <label className="flex items-center gap-1 text-text-secondary" title="Play automatically in Preview and the exported site">
          <input type="checkbox" className="accent-accent" checked={anim.autoplay} onChange={(e) => setTimelineSetting('autoplay', e.target.checked)} />
          Autoplay
        </label>
        <div className="flex-1" />
        {selectedObject ? (
          <>
            <select aria-label="Property to keyframe" className="max-w-40 rounded-control border border-border-base bg-canvas px-1 py-0.5" value={newProp} onChange={(e) => setNewProp(e.target.value)}>
              {props.map((p) => (
                <option key={p.path} value={p.path}>
                  {p.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-control bg-accent-soft px-2 py-1 text-accent hover:bg-accent/20"
              onClick={() => {
                const path = props.some((p) => p.path === newProp) ? newProp : props[0]?.path;
                if (path) addKeyframeAt(selectedObject.id, path, useEditorStore.getState().time);
              }}
            >
              <Plus size={13} /> Keyframe “{selectedObject.name}”
            </button>
          </>
        ) : (
          <span className="text-text-muted">Select an object to add keyframes</span>
        )}
        <input
          type="range"
          aria-label="Timeline zoom"
          className="ml-2 w-24 accent-accent"
          min={30}
          max={400}
          value={pxPerSec}
          onChange={(e) => setPxPerSec(Number(e.target.value))}
        />
      </div>

      <div className="flex min-h-0 flex-1 overflow-auto" ref={lane} data-testid="timeline-lanes">
        <div className="sticky left-0 z-10 shrink-0 border-r border-border-base bg-panel" style={{ width: LEFT }}>
          <div className="flex h-6 items-center border-b border-border-base px-2 text-[10px] uppercase tracking-wide text-text-muted">Tracks</div>
          {tracks.length === 0 && <p className="p-2 text-xs text-text-muted">No tracks. Select an object and add a keyframe, or use the ◆ buttons in Properties.</p>}
          {tracks.map((t) => (
            <div key={t.id} className={cn('group flex items-center gap-1 border-b border-border-base px-2 text-xs', !t.visible && 'opacity-50')} style={{ height: ROW }} data-testid="track-row">
              <span className="min-w-0 flex-1 truncate text-text-secondary" title={formatTrackLabel(doc, t)}>
                {formatTrackLabel(doc, t)}
              </span>
              <button type="button" aria-label={t.visible ? 'Disable track' : 'Enable track'} className="text-text-muted hover:text-text-primary" onClick={() => toggleTrack(t.id, 'visible')}>
                {t.visible ? <Eye size={12} /> : <EyeOff size={12} />}
              </button>
              <button type="button" aria-label={t.locked ? 'Unlock track' : 'Lock track'} className="text-text-muted hover:text-text-primary" onClick={() => toggleTrack(t.id, 'locked')}>
                {t.locked ? <Lock size={12} /> : <Unlock size={12} />}
              </button>
              <button type="button" aria-label="Delete track" className="text-text-muted opacity-0 hover:text-danger group-hover:opacity-100" onClick={() => removeTrack(t.id)}>
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>

        <div className="relative shrink-0" style={{ width }}>
          <div className="sticky top-0 z-[5] h-6 cursor-ew-resize border-b border-border-base bg-panel" onPointerDown={scrub} data-testid="timeline-ruler">
            {ticks.map((t) => (
              <div key={t} className="absolute top-0 h-full border-l border-border-base" style={{ left: t * pxPerSec }}>
                {Number.isInteger(t) && <span className="ml-1 text-[10px] text-text-muted">{t}s</span>}
              </div>
            ))}
          </div>
          {tracks.map((t) => {
            const obj = findObject(doc, t.targetId);
            return (
              <div
                key={t.id}
                className="relative border-b border-border-base"
                style={{ height: ROW }}
                onPointerDown={(e) => {
                  if (e.button === 0) {
                    setTime(timeAt(e.clientX));
                    if (useSessionStore.getState().selection?.kind === 'keyframe') useSessionStore.getState().select(null);
                  }
                }}
                onDoubleClick={(e) => {
                  if (!obj || t.locked) return;
                  const time = timeAt(e.clientX);
                  addKeyframeAt(t.targetId, t.property, time, sampleTrack(t, time) ?? readProperty(obj, t.property));
                }}
              >
                <div className="absolute inset-y-0 left-0 bg-hover/30" style={{ width: anim.duration * pxPerSec }} />
                {t.keyframes.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    aria-label={`Keyframe ${k.time.toFixed(2)}s = ${k.value}`}
                    aria-pressed={keySel.includes(k.id)}
                    className={cn('absolute top-1/2 -translate-x-1/2 -translate-y-1/2', keySel.includes(k.id) ? 'text-accent' : 'text-warning', t.locked && 'cursor-not-allowed')}
                    style={{ left: k.time * pxPerSec }}
                    onPointerDown={(e) => !t.locked && onKeyPointerDown(e, k.id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      const ids = keySel.includes(k.id) ? keySel : [k.id];
                      if (!keySel.includes(k.id)) useSessionStore.getState().select({ kind: 'keyframe', id: k.id });
                      setMenu({ x: e.clientX, y: e.clientY, ids });
                    }}
                    data-testid="keyframe"
                  >
                    <Diamond size={12} fill="currentColor" />
                  </button>
                ))}
              </div>
            );
          })}
          <div ref={playhead} className="pointer-events-none absolute inset-y-0 left-0 z-[6] w-px bg-accent" data-testid="playhead" />
        </div>
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            ...INTERPOLATIONS.map((i: Interpolation) => ({ id: i, label: `Easing: ${EASING_LABELS[i]}`, onSelect: () => setKeysInterpolation(menu.ids, i) })),
            'separator' as const,
            { id: 'del', label: 'Delete keyframes', shortcut: 'Del', danger: true, onSelect: deleteSelectedKeys },
          ]}
        />
      )}
    </div>
  );
}
