/**
 * Inspector for a website element: name/visibility, type-specific content,
 * and layout / spacing / size / typography / appearance styles for the
 * active breakpoint (tablet and mobile store overrides; inherited values
 * are shown and can be reset).
 */
import { RotateCcw } from 'lucide-react';
import type { BreakpointKey, ProjectDocument, WebElement } from '../../core/document/types';
import { ELEMENT_LABELS } from '../../core/document/factory';
import { findElement } from '../../core/document/queries';
import { useEditorStore } from '../../core/store/editorStore';
import { CheckField, Row, Section, SelectField, TextField } from '../../ui/fields';
import { resolveStyle, styleSource, type StyleKey } from '../../website/styleKeys';
import { isContainer } from '../../website/elementOps';
import { setElementProp, setStyle, updateElement, outdentSelected } from './canvasActions';
import { MotionSection } from './MotionSection';

type StyleControl = { key: StyleKey; label: string; options?: readonly string[]; placeholder?: string };

const LAYOUT: StyleControl[] = [
  { key: 'display', label: 'Display', options: ['block', 'flex', 'grid', 'inline-block', 'none'] },
  { key: 'flexDirection', label: 'Direction', options: ['row', 'column', 'row-reverse', 'column-reverse'] },
  { key: 'flexWrap', label: 'Wrap', options: ['nowrap', 'wrap'] },
  { key: 'justifyContent', label: 'Justify', options: ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'] },
  { key: 'alignItems', label: 'Align', options: ['stretch', 'flex-start', 'center', 'flex-end', 'baseline'] },
  { key: 'gap', label: 'Gap', placeholder: '16px' },
  { key: 'gridTemplateColumns', label: 'Grid columns', placeholder: 'repeat(3, 1fr)' },
];
const SPACING: StyleControl[] = [
  { key: 'padding', label: 'Padding', placeholder: '16px 24px' },
  { key: 'margin', label: 'Margin', placeholder: '0px auto' },
];
const SIZE: StyleControl[] = [
  { key: 'width', label: 'Width', placeholder: '100%' },
  { key: 'height', label: 'Height', placeholder: 'auto' },
  { key: 'minHeight', label: 'Min height', placeholder: '320px' },
  { key: 'maxWidth', label: 'Max width', placeholder: '1200px' },
];
const TYPE: StyleControl[] = [
  { key: 'fontFamily', label: 'Font', placeholder: 'Inter, sans-serif' },
  { key: 'fontSize', label: 'Size', placeholder: '16px' },
  { key: 'fontWeight', label: 'Weight', options: ['300', '400', '500', '600', '700', '800'] },
  { key: 'lineHeight', label: 'Line height', placeholder: '1.5' },
  { key: 'letterSpacing', label: 'Letter spacing', placeholder: '0.02em' },
  { key: 'textAlign', label: 'Align', options: ['left', 'center', 'right', 'justify'] },
  { key: 'color', label: 'Color', placeholder: '#ffffff' },
];
const LOOK: StyleControl[] = [
  { key: 'background', label: 'Background', placeholder: '#1a1d26 or linear-gradient(…)' },
  { key: 'border', label: 'Border', placeholder: '1px solid #333' },
  { key: 'borderRadius', label: 'Radius', placeholder: '12px' },
  { key: 'opacity', label: 'Opacity', placeholder: '1' },
  { key: 'boxShadow', label: 'Shadow', placeholder: '0 8px 24px rgba(0,0,0,.3)' },
];

function StyleRow({ el, c, bp }: { el: WebElement; c: StyleControl; bp: BreakpointKey }) {
  const value = resolveStyle(el, bp)[c.key] ?? '';
  const source = styleSource(el, c.key, bp);
  const own = source === bp;
  const inherited = source !== null && !own;
  return (
    <Row label={c.label}>
      <div className="flex min-w-0 flex-1 items-center gap-1">
        {c.options ? (
          <select
            aria-label={c.label}
            className={`min-w-0 flex-1 rounded-control border border-border-base bg-canvas px-1 py-0.5 text-xs ${inherited ? 'text-text-muted' : 'text-text-primary'}`}
            value={value}
            onChange={(e) => setStyle(el.id, c.key, e.target.value || undefined, bp)}
          >
            <option value="">—</option>
            {c.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : (
          <input
            key={`${el.id}-${c.key}-${bp}-${value}`}
            aria-label={c.label}
            placeholder={c.placeholder}
            defaultValue={value}
            maxLength={200}
            className={`min-w-0 flex-1 rounded-control border border-border-base bg-canvas px-1.5 py-0.5 text-xs ${inherited ? 'text-text-muted' : 'text-text-primary'}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') {
                (e.target as HTMLInputElement).value = value;
                (e.target as HTMLInputElement).blur();
              }
            }}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v === value) return;
              if (!setStyle(el.id, c.key, v || undefined, bp)) e.target.value = value;
            }}
          />
        )}
        {own && bp !== 'desktop' ? (
          <button type="button" aria-label={`Reset ${c.label} to inherited`} title="Reset to inherited value" className="text-text-muted hover:text-text-primary" onClick={() => setStyle(el.id, c.key, undefined, bp)}>
            <RotateCcw size={11} />
          </button>
        ) : (
          <span className="w-[11px]" />
        )}
      </div>
    </Row>
  );
}

function StyleSection({ title, el, controls, bp }: { title: string; el: WebElement; controls: StyleControl[]; bp: BreakpointKey }) {
  return (
    <Section title={title}>
      {controls.map((c) => (
        <StyleRow key={c.key} el={el} c={c} bp={bp} />
      ))}
    </Section>
  );
}

export function ElementProperties({ doc, id }: { doc: ProjectDocument; id: string }) {
  const bp = useEditorStore((s) => s.breakpoint);
  const found = findElement(doc, id);
  if (!found) return <p className="p-3 text-xs text-text-muted">Element not found.</p>;
  const el = found.element;
  const images = doc.assets.filter((a) => a.kind === 'image');
  const text = ['heading', 'text', 'button', 'link'].includes(el.type);
  const typographic = text || isContainer(el);
  return (
    <div data-testid="element-properties">
      <Section title={ELEMENT_LABELS[el.type]}>
        <Row label="Name">
          <TextField label="Element name" value={el.name} maxLength={80} onCommit={(v) => v.trim() && updateElement(id, { name: v.trim() })} />
        </Row>
        <Row label="Visible">
          <CheckField label="Visible" value={el.visible} onCommit={(v) => updateElement(id, { visible: v })} />
        </Row>
        {found.page.elements.some((e) => e.children.includes(id)) && (
          <button type="button" className="text-xs text-accent hover:underline" onClick={outdentSelected}>
            Move out of parent
          </button>
        )}
      </Section>

      <Section title="Content">
        {text && (
          <Row label="Text">
            <TextField label="Text" value={String(el.props.text ?? '')} maxLength={2000} onCommit={(v) => setElementProp(id, 'text', v)} />
          </Row>
        )}
        {el.type === 'heading' && (
          <Row label="Level">
            <SelectField
              label="Heading level"
              value={String(el.props.level ?? 2)}
              options={['1', '2', '3', '4', '5', '6'].map((v) => ({ value: v, label: `H${v}` }))}
              onCommit={(v) => setElementProp(id, 'level', Number(v))}
            />
          </Row>
        )}
        {(el.type === 'button' || el.type === 'link') && (
          <Row label="Link">
            <TextField label="Link URL" value={String(el.props.href ?? '')} maxLength={500} onCommit={(v) => setElementProp(id, 'href', v.trim())} />
          </Row>
        )}
        {el.type === 'image' && (
          <>
            <Row label="Image">
              <select
                aria-label="Image asset"
                className="min-w-0 flex-1 rounded-control border border-border-base bg-canvas px-1 py-0.5 text-xs text-text-primary"
                value={String(el.props.assetId ?? '')}
                onChange={(e) => setElementProp(id, 'assetId', e.target.value)}
              >
                <option value="">None</option>
                {images.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Row>
            {images.length === 0 && <p className="text-[11px] text-text-muted">Import images in the Assets workspace.</p>}
            <Row label="Alt text">
              <TextField label="Alt text" value={String(el.props.alt ?? '')} maxLength={300} onCommit={(v) => setElementProp(id, 'alt', v)} />
            </Row>
          </>
        )}
        {el.type === 'video' && (
          <>
            <Row label="Video URL">
              <TextField label="Video URL" value={String(el.props.src ?? '')} maxLength={500} onCommit={(v) => setElementProp(id, 'src', v.trim())} />
            </Row>
            {(['autoplay', 'loop', 'muted', 'controls'] as const).map((k) => (
              <Row key={k} label={k[0].toUpperCase() + k.slice(1)}>
                <CheckField label={k} value={Boolean(el.props[k])} onCommit={(v) => setElementProp(id, k, v)} />
              </Row>
            ))}
          </>
        )}
        {el.type === 'scene3d' && (
          <Row label="Interactive">
            <CheckField label="Interactive" value={el.props.interactive !== false} onCommit={(v) => setElementProp(id, 'interactive', v)} />
          </Row>
        )}
        {!text && !['image', 'video', 'scene3d'].includes(el.type) && <p className="text-[11px] text-text-muted">No content settings — add child elements on the canvas.</p>}
      </Section>

      <MotionSection el={el} />

      <p className="px-3 pt-2 text-[11px] text-text-muted" data-testid="style-breakpoint">
        Styles for <strong className="text-text-secondary">{bp}</strong>
        {bp === 'desktop' ? ' (base — tablet and mobile inherit)' : ' (overrides; grey values are inherited)'}
      </p>
      {isContainer(el) && <StyleSection title="Layout" el={el} controls={LAYOUT} bp={bp} />}
      <StyleSection title="Spacing" el={el} controls={SPACING} bp={bp} />
      <StyleSection title="Size" el={el} controls={SIZE} bp={bp} />
      {typographic && <StyleSection title="Typography" el={el} controls={TYPE} bp={bp} />}
      <StyleSection title="Appearance" el={el} controls={el.type === 'image' ? [...LOOK, { key: 'objectFit', label: 'Fit', options: ['cover', 'contain', 'fill'] }] : LOOK} bp={bp} />
    </div>
  );
}
