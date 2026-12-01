/**
 * Small helpers for writing element-tree specs (the build_website format)
 * by hand: section presets and the demo website use them. Colours use the
 * theme variables so presets match any site theme.
 */
import type { ElementSpec } from '../agent/tools';

type Style = Record<string, string>;
type Props = Record<string, string | number | boolean>;

export const ACCENT = 'var(--nw-accent)';
export const TEXT = 'var(--nw-text)';
export const BG = 'var(--nw-bg)';
export const MUTED_BG = 'rgba(255, 255, 255, 0.04)';
export const HAIRLINE = '1px solid rgba(255, 255, 255, 0.08)';

export interface Responsive {
  tablet?: Style;
  mobile?: Style;
}

function el(type: ElementSpec['type'], name: string | undefined, props: Props | undefined, style: Style | undefined, r?: Responsive, children?: ElementSpec[]): ElementSpec {
  return {
    type,
    ...(name ? { name } : {}),
    ...(props ? { props } : {}),
    ...(style ? { style } : {}),
    ...(r?.tablet ? { tabletStyle: r.tablet } : {}),
    ...(r?.mobile ? { mobileStyle: r.mobile } : {}),
    ...(children ? { children } : {}),
  };
}

/** Scroll-triggered entrance used across presets. */
export const reveal = (delay = 0, motion = 'fade-up'): Props => ({ motion, motionTrigger: 'scroll', motionDelay: delay, motionDuration: 700 });

export function section(name: string, children: ElementSpec[], style: Style = {}, r?: Responsive): ElementSpec {
  return el('section', name, undefined, { padding: '96px 48px', gap: '24px', minHeight: '0px', ...style }, { mobile: { padding: '56px 20px', ...r?.mobile }, tablet: r?.tablet }, children);
}

/** A centred column with a max width (inside a section). */
export function column(children: ElementSpec[], style: Style = {}, name = 'Content'): ElementSpec {
  return el('container', name, undefined, { display: 'flex', flexDirection: 'column', gap: '16px', width: '100%', maxWidth: '1120px', margin: '0px auto', ...style }, undefined, children);
}

export function row(children: ElementSpec[], style: Style = {}, r?: Responsive, name = 'Row'): ElementSpec {
  return el('container', name, undefined, { display: 'flex', flexDirection: 'row', flexWrap: 'wrap', gap: '16px', alignItems: 'center', ...style }, r, children);
}

/** A responsive grid: `cols` columns on desktop, 2 on tablet, 1 on mobile. */
export function grid(cols: number, children: ElementSpec[], style: Style = {}, name = 'Grid'): ElementSpec {
  return el(
    'container',
    name,
    undefined,
    { display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: '20px', width: '100%', ...style },
    { tablet: { gridTemplateColumns: `repeat(${Math.min(cols, 2)}, 1fr)` }, mobile: { gridTemplateColumns: '1fr' } },
    children,
  );
}

export function card(children: ElementSpec[], style: Style = {}, props?: Props, name = 'Card'): ElementSpec {
  return el('card', name, props, { background: MUTED_BG, border: HAIRLINE, borderRadius: '16px', padding: '28px', gap: '10px', ...style }, undefined, children);
}

export function heading(text: string, level = 2, style: Style = {}, props: Props = {}, r?: Responsive): ElementSpec {
  const size = ({ 1: '64px', 2: '44px', 3: '24px', 4: '18px' } as Record<number, string>)[level] ?? '16px';
  const mobile = ({ 1: '38px', 2: '30px', 3: '20px' } as Record<number, string>)[level];
  return el('heading', undefined, { text, level, ...props }, { fontSize: size, fontWeight: level <= 2 ? '700' : '600', lineHeight: '1.15', margin: '0px', ...style }, { mobile: mobile ? { fontSize: mobile, ...r?.mobile } : r?.mobile, tablet: r?.tablet });
}

export function eyebrow(text: string, props: Props = {}): ElementSpec {
  return el('text', 'Eyebrow', { text, ...props }, { fontSize: '13px', fontWeight: '600', letterSpacing: '0.14em', color: ACCENT, margin: '0px' });
}

export function text(t: string, style: Style = {}, props: Props = {}): ElementSpec {
  return el('text', undefined, { text: t, ...props }, { fontSize: '17px', lineHeight: '1.65', opacity: '0.82', margin: '0px', maxWidth: '680px', ...style });
}

export function button(label: string, href: string, variant: 'primary' | 'ghost' = 'primary', props: Props = {}): ElementSpec {
  const style: Style =
    variant === 'primary'
      ? { padding: '14px 26px', borderRadius: '999px', background: ACCENT, color: '#ffffff', fontWeight: '600', border: 'none' }
      : { padding: '13px 25px', borderRadius: '999px', background: 'transparent', color: TEXT, fontWeight: '600', border: '1px solid rgba(255, 255, 255, 0.25)' };
  return el('button', variant === 'primary' ? 'Primary button' : 'Secondary button', { text: label, href, ...props }, style);
}

export function link(label: string, href: string, style: Style = {}): ElementSpec {
  return el('link', label, { text: label, href }, { color: TEXT, opacity: '0.8', fontSize: '15px', ...style });
}

export function image(alt: string, assetId = '', style: Style = {}, props: Props = {}): ElementSpec {
  return el('image', alt.slice(0, 60) || 'Image', { assetId, alt, ...props }, { width: '100%', borderRadius: '16px', objectFit: 'cover', ...style });
}

export function scene3d(height = '520px', style: Style = {}, props: Props = {}): ElementSpec {
  return el('scene3d', '3D Scene', { interactive: true, ...props }, { width: '100%', height, borderRadius: '20px', ...style }, { mobile: { height: '360px' } });
}

export function spacer(height = '48px'): ElementSpec {
  return el('spacer', 'Spacer', undefined, { height });
}

export function nav(brand: string, links: [label: string, href: string][], cta?: [label: string, href: string]): ElementSpec {
  return el(
    'navigation',
    'Navigation',
    undefined,
    { display: 'flex', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '20px', padding: '18px 48px', borderRadius: '0px', background: 'rgba(0, 0, 0, 0.25)' },
    { mobile: { padding: '14px 20px', gap: '12px' } },
    [
      el('heading', 'Brand', { text: brand, level: 3 }, { fontSize: '20px', fontWeight: '800', letterSpacing: '0.12em', margin: '0px' }),
      row(links.map(([l, h]) => link(l, h)), { gap: '22px' }, { mobile: { gap: '12px' } }, 'Links'),
      ...(cta ? [button(cta[0], cta[1])] : []),
    ],
  );
}

export function footer(brand: string, tagline: string, links: [label: string, href: string][]): ElementSpec {
  return section(
    'Footer',
    [
      column(
        [
          row(
            [
              el('container', 'Brand column', undefined, { display: 'flex', flexDirection: 'column', gap: '8px' }, undefined, [
                heading(brand, 3, { letterSpacing: '0.12em' }),
                text(tagline, { fontSize: '14px' }),
              ]),
              row(links.map(([l, h]) => link(l, h, { fontSize: '14px' })), { gap: '18px' }, undefined, 'Footer links'),
            ],
            { justifyContent: 'space-between', alignItems: 'flex-start', gap: '32px' },
          ),
          text(`© ${new Date().getFullYear()} ${brand}. All rights reserved.`, { fontSize: '13px', opacity: '0.5' }),
        ],
        { gap: '28px' },
      ),
    ],
    { padding: '56px 48px', background: 'rgba(0, 0, 0, 0.2)' },
  );
}
