/**
 * The NOVA Orb demo project (docs/PRESETS.md): a 10-page product-launch
 * website with a live 3D hero, scroll motion, a timeline animation and
 * Node Lab interactions, built only from normal, editable project data so
 * people can open it and see how a NODEWEB site is put together.
 * Images are bundled JPGs (src/presets/demo/images) imported as assets.
 */
import type { Asset, Page, ProjectDocument } from '../../core/document/types';
import { createEmptyProject } from '../../core/document/factory';
import { addPage } from '../../website/elementOps';
import { applyValidated, insertElementSpecs, type ElementSpec } from '../../agent/tools';
import { describeFile } from '../../core/assets/assetLibrary';
import { blobStore } from '../../core/assets/assetStore';
import { buildOrb } from '../objects3d';
import { camera, interaction, light, mesh } from '../sceneKit';
import { ACCENT, button, card, column, eyebrow, footer, grid, heading, image, nav, reveal, row, scene3d, section, spacer, text } from '../specKit';

export const DEMO_IMAGES = [
  'orb-hero',
  'orb-light-ring',
  'orb-app',
  'orb-sketches',
  'orb-internals',
  'orb-colourways',
  'orb-living-room',
  'orb-kitchen',
  'nova-team',
  'nova-lab',
] as const;
export type DemoImage = (typeof DEMO_IMAGES)[number];

/** Loads the bytes of one bundled image (file name like "orb-hero.jpg"). */
export type DemoImageLoader = (fileName: string) => Promise<Uint8Array>;

const BUNDLED = import.meta.glob<string>('./images/*.jpg', { eager: true, query: '?url', import: 'default' });

/** Default loader: fetch the image Vite bundled with the app. */
export const fetchBundledImage: DemoImageLoader = async (fileName) => {
  const url = BUNDLED[`./images/${fileName}`];
  if (!url) throw new Error(`The demo image “${fileName}” is missing from the app bundle.`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load the demo image “${fileName}” (HTTP ${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
};

export const DEMO_PROJECT_NAME = 'NOVA Orb launch (demo)';

const ALT: Record<DemoImage, string> = {
  'orb-hero': 'NOVA Orb glowing on a dark background',
  'orb-light-ring': 'Close-up of the light rings',
  'orb-app': 'The NOVA app on a phone next to the Orb',
  'orb-sketches': 'Early design sketches of the Orb',
  'orb-internals': 'Exploded view of the Orb’s internals',
  'orb-colourways': 'The Orb in three colourways',
  'orb-living-room': 'The Orb on a sideboard in a living room',
  'orb-kitchen': 'The Orb on a kitchen counter',
  'nova-team': 'The Nova team in the studio',
  'nova-lab': 'Prototype bench in the Nova lab',
};

type PageKey = 'home' | 'features' | 'design' | 'colours' | 'home-life' | 'specs' | 'about' | 'preorder' | 'contact' | 'build';

const PAGE_NAMES: Record<Exclude<PageKey, 'home'>, string> = {
  features: 'Features',
  design: 'Design',
  colours: 'Colours',
  'home-life': 'In your home',
  specs: 'Specs',
  about: 'About',
  preorder: 'Pre-order',
  contact: 'Contact',
  build: 'Behind the build',
};

interface Ctx {
  img: (key: DemoImage, style?: Record<string, string>, props?: Record<string, string | number | boolean>) => ElementSpec;
  href: Record<PageKey, string>;
}

const BRAND = 'NOVA';

function chrome(c: Ctx, body: ElementSpec[]): ElementSpec[] {
  return [
    nav(
      BRAND,
      [
        ['Features', c.href.features],
        ['Design', c.href.design],
        ['Colours', c.href.colours],
        ['Specs', c.href.specs],
        ['About', c.href.about],
      ],
      ['Pre-order', c.href.preorder],
    ),
    ...body,
    footer(BRAND, 'NOVA Orb: light, sound and calm for every room. A NODEWEB demo site.', [
      ['In your home', c.href['home-life']],
      ['Behind the build', c.href.build],
      ['Contact', c.href.contact],
      ['Home', c.href.home],
    ]),
  ];
}

/** Page intro band used by every inner page. */
function intro(kicker: string, title: string, body: string): ElementSpec {
  return section(
    'Intro',
    [column([eyebrow(kicker, { motion: 'fade-in' }), heading(title, 1, { maxWidth: '860px' }, { motion: 'fade-up', motionTrigger: 'load', motionDelay: 80 }), text(body, {}, { motion: 'fade-up', motionTrigger: 'load', motionDelay: 200 })], { gap: '18px' })],
    { padding: '120px 48px 56px' },
    { mobile: { padding: '72px 20px 32px' } },
  );
}

function split(c: Ctx, name: string, img: DemoImage, kicker: string, title: string, body: string, imageFirst = true): ElementSpec {
  const picture = c.img(img, { height: '420px' }, reveal(0, imageFirst ? 'slide-right' : 'slide-left'));
  const copy = column([eyebrow(kicker), heading(title, 2), text(body)], { justifyContent: 'center', alignItems: 'flex-start', margin: '0px' }, 'Copy');
  return section(name, [column([grid(2, imageFirst ? [picture, copy] : [copy, picture], { gap: '56px', alignItems: 'center' })])]);
}

const featureCards = (items: [string, string][], cols = 3) =>
  grid(cols, items.map(([t, d], i) => card([heading(t, 3), text(d, { fontSize: '15px' })], {}, reveal(80 + (i % cols) * 110))));

function pages(c: Ctx): Record<PageKey, ElementSpec[]> {
  return {
    home: chrome(c, [
      section(
        'Hero',
        [
          column([
            row(
              [
                column(
                  [
                    eyebrow('INTRODUCING NOVA ORB', { motion: 'fade-in', motionTrigger: 'load' }),
                    heading('Light that listens.', 1, { fontSize: '76px' }, { motion: 'fade-up', motionTrigger: 'load', motionDelay: 120 }),
                    text('A glass sphere with a living core. NOVA Orb fills your room with adaptive light and 360° sound, and answers to a touch, a word or a glance.', {}, { motion: 'fade-up', motionTrigger: 'load', motionDelay: 260 }),
                    row([button('Pre-order, $249', c.href.preorder), button('See the features', c.href.features, 'ghost')], {}, undefined, 'Buttons'),
                    text('Hover the Orb to wake it. Scroll to move closer.', { fontSize: '13px', opacity: '0.55' }),
                  ],
                  { maxWidth: '500px', margin: '0px', alignItems: 'flex-start', gap: '20px' },
                  'Copy',
                ),
                scene3d('580px', { width: '600px' }, { motion: 'zoom-in', motionTrigger: 'load', motionDelay: 150 }),
              ],
              { justifyContent: 'space-between', gap: '40px', flexWrap: 'wrap' },
              { tablet: { justifyContent: 'center' }, mobile: { flexDirection: 'column' } },
              'Split',
            ),
          ]),
        ],
        { minHeight: '700px', justifyContent: 'center', padding: '72px 48px', background: 'radial-gradient(circle at 75% 45%, rgba(56, 217, 255, 0.14), transparent 55%)' },
      ),
      section('Highlights', [
        column([
          eyebrow('WHY ORB', reveal()),
          heading('One object. Three superpowers.', 2, {}, reveal(80)),
          featureCards([
            ['Adaptive light', '16 million colours that follow the sun, your music or your mood.'],
            ['Room-filling sound', 'Six drivers and a passive radiator tuned for 360° audio.'],
            ['Calm by design', 'No screens and no buttons. Just touch, voice and presence.'],
          ]),
        ]),
      ]),
      section('Lifestyle', [column([c.img('orb-living-room', { height: '520px' }, reveal(0, 'zoom-in')), row([text('Made for the room you live in.', { fontSize: '20px', opacity: '1' }), button('See it at home', c.href['home-life'], 'ghost')], { justifyContent: 'space-between' })], { gap: '20px' })]),
      section('Stats', [
        column([
          grid(
            4,
            [
              ['24 h', 'Battery on the go'],
              ['360°', 'Sound field'],
              ['16 M', 'Colours'],
              ['1.2 kg', 'Glass and aluminium'],
            ].map(([n, l], i) => card([heading(n, 2, { color: ACCENT }), text(l, { fontSize: '14px' })], { textAlign: 'center', alignItems: 'center' }, reveal(i * 100, 'zoom-in'))),
          ),
        ]),
      ], { padding: '48px 48px' }),
      section(
        'Call to action',
        [column([heading('Ships this spring.', 2, { textAlign: 'center' }, reveal(0, 'zoom-in')), text('Reserve yours today. Free delivery and a 60-day home trial.', { textAlign: 'center', margin: '0px auto' }), row([button('Pre-order now', c.href.preorder), button('How this site was made', c.href.build, 'ghost')], { justifyContent: 'center' })], { alignItems: 'center' })],
        { background: 'linear-gradient(135deg, rgba(123, 97, 255, 0.28), rgba(56, 217, 255, 0.14))', borderRadius: '24px', margin: '24px 48px 72px' },
        { mobile: { margin: '16px' } },
      ),
    ]),

    features: chrome(c, [
      intro('FEATURES', 'Everything an Orb can do.', 'Light, sound and a little intelligence, wrapped in glass. Here is what is inside the sphere.'),
      split(c, 'Light', 'orb-light-ring', 'ADAPTIVE LIGHT', 'Light that follows your day.', 'Three orbit rings and a glowing core blend 16 million colours. Morning light is cool and bright; evenings fade to a warm amber glow.'),
      split(c, 'App', 'orb-app', 'ONE APP', 'Everything in your pocket.', 'Scenes, schedules and music in one calm app. Or skip the phone: tap the glass, or just ask.', false),
      section('All features', [
        column([
          heading('And there’s more', 2, {}, reveal()),
          featureCards([
            ['Presence sensing', 'Wakes softly when you walk in, sleeps when you leave.'],
            ['Spatial audio', 'Six drivers fill the room evenly in every direction.'],
            ['Sunrise alarm', 'Wakes you with light first, then sound.'],
            ['Multi-room', 'Pair Orbs to play and glow in sync.'],
            ['Private by default', 'Voice is processed on the device. Nothing leaves your home.'],
            ['Wireless charging', 'Lift it off the base and take it outside for 24 hours.'],
          ]),
        ]),
      ]),
    ]),

    design: chrome(c, [
      intro('DESIGN', 'Drawn by hand. Shaped by light.', 'Two years, four hundred sketches and thirty prototypes went into a single, simple sphere.'),
      split(c, 'Sketches', 'orb-sketches', 'THE IDEA', 'It started on paper.', 'We wanted an object that looks beautiful when it is off. A sphere was the only shape that felt calm from every angle.'),
      section('Inside', [column([eyebrow('INSIDE THE ORB', reveal()), heading('Every layer has a job.', 2, {}, reveal(80)), c.img('orb-internals', { height: '560px' }, reveal(120, 'zoom-in')), text('Frosted glass shell, light-guide rings, the core LED array, a six-driver acoustic chamber and a machined aluminium base.', { fontSize: '15px' })], { gap: '20px' })]),
      section('Materials', [
        column([
          featureCards([
            ['Hand-blown glass', 'Frosted inside so light glows evenly with no hot spots.'],
            ['Recycled aluminium', 'The base is milled from a single block, then anodised.'],
            ['Repairable', 'Four screws open it up. Every part can be replaced.'],
          ]),
        ]),
      ]),
    ]),

    colours: chrome(c, [
      intro('COLOURS', 'Pick your glow.', 'Three finishes for the base. Light in any colour you like.'),
      section('Colourways', [column([c.img('orb-colourways', { height: '520px' }, reveal(0, 'zoom-in'))])]),
      section('Finishes', [
        column([
          grid(
            3,
            [
              ['Graphite', 'Deep anodised grey. Disappears in the dark.', '#2a2d34'],
              ['Pearl', 'Soft white that brightens any shelf.', '#e9e6df'],
              ['Aurora', 'Brushed titanium with a hint of violet.', '#8f86b8'],
            ].map(([n, d, swatch], i) =>
              card([row([], { width: '44px', height: '44px', borderRadius: '999px', background: swatch, border: '1px solid rgba(255, 255, 255, 0.2)' }, undefined, 'Swatch'), heading(n, 3), text(d, { fontSize: '15px' })], {}, reveal(i * 110)),
            ),
          ),
        ]),
      ]),
      section('Try it in 3D', [column([heading('Spin it yourself', 2, {}, reveal()), text('This is the same live 3D scene as the home page. Hover the Orb while it plays.'), scene3d('460px')], { gap: '18px' })]),
    ]),

    'home-life': chrome(c, [
      intro('IN YOUR HOME', 'At home in every room.', 'On a sideboard, a kitchen counter or a bedside table. The Orb looks like it belongs.'),
      section('Rooms', [column([grid(2, [c.img('orb-living-room', { height: '380px' }, reveal(0, 'slide-right')), c.img('orb-kitchen', { height: '380px' }, reveal(120, 'slide-left'))], { gap: '20px' })])]),
      section('Testimonials', [
        column([
          heading('Early owners say', 2, {}, reveal()),
          grid(
            3,
            [
              ['“Our living room finally feels finished.”', 'Hana, Tokyo'],
              ['“The sunrise alarm changed my mornings.”', 'Diego, Madrid'],
              ['“Guests always ask what it is.”', 'Ritu, Bengaluru'],
            ].map(([q, a], i) => card([text(q, { fontSize: '18px', opacity: '1' }), text(a, { fontSize: '14px', color: ACCENT, opacity: '1' })], {}, reveal(i * 110))),
          ),
        ]),
      ]),
    ]),

    specs: chrome(c, [
      intro('SPECS', 'The details.', 'Everything inside a 14 cm sphere.'),
      section('Specifications', [
        column([
          grid(
            2,
            [
              ['Size', '14 cm sphere, 19 cm with base'],
              ['Weight', '1.2 kg'],
              ['Light', 'Core LED array plus 3 light-guide rings, 16 M colours, 1100 lm'],
              ['Audio', '6 full-range drivers, passive radiator, 360° sound'],
              ['Battery', 'Up to 24 h; wireless charging base'],
              ['Connectivity', 'Wi-Fi 6, Bluetooth 5.3, Matter, Thread'],
              ['Sensors', 'Presence, ambient light, touch, 4 far-field microphones'],
              ['Materials', 'Hand-blown glass, recycled aluminium'],
            ].map(([k, v], i) => card([text(k, { fontSize: '13px', color: ACCENT, opacity: '1' }), text(v, { fontSize: '17px', opacity: '1' })], { padding: '20px' }, reveal((i % 2) * 80))),
            { gap: '14px' },
          ),
        ]),
      ]),
    ]),

    about: chrome(c, [
      intro('ABOUT NOVA', 'A small team that cares about light.', 'Nova is a 14-person design studio of industrial designers, acoustic engineers and lighting nerds.'),
      split(c, 'Team', 'nova-team', 'THE TEAM', 'Designers and engineers, side by side.', 'We sketch, prototype and test in the same room, so design and engineering never drift apart.'),
      split(c, 'Lab', 'nova-lab', 'THE LAB', 'Thirty prototypes later.', 'Every Orb was tested on our bench for light uniformity, sound and heat before we chose the final design.', false),
      section('Values', [
        column([
          featureCards([
            ['Calm technology', 'Products should fade into life, not demand attention.'],
            ['Built to last', 'Repairable parts and five years of software updates.'],
            ['Privacy first', 'Your home is yours. Processing stays on the device.'],
          ]),
        ]),
      ]),
    ]),

    preorder: chrome(c, [
      intro('PRE-ORDER', 'Reserve your Orb.', 'Ships this spring. Free delivery, a 60-day home trial and a two-year warranty.'),
      section('Editions', [
        column([
          grid(
            3,
            [
              ['Orb', '$249', 'One Orb with charging base', false],
              ['Orb Duo', '$449', 'Two Orbs for stereo sound and synced light', true],
              ['Orb Home', '$799', 'Four Orbs for multi-room', false],
            ].map(([n, p, d, hot], i) =>
              card([heading(String(n), 3), heading(String(p), 2, { color: ACCENT }), text(String(d), { fontSize: '15px' }), button('Reserve', c.href.contact, hot ? 'primary' : 'ghost')], hot ? { border: `2px solid ${ACCENT}` } : {}, reveal(i * 110)),
            ),
          ),
        ]),
      ]),
      section('FAQ', [
        column(
          [
            heading('Questions', 2, {}, reveal()),
            ...[
              ['When will it ship?', 'First deliveries begin this spring, in reservation order.'],
              ['Can I cancel?', 'Yes. Reservations are fully refundable until shipping.'],
              ['Does it need a subscription?', 'No. Every feature works without one.'],
            ].map(([q, a], i) => card([heading(q, 3, { fontSize: '19px' }), text(a, { fontSize: '15px' })], { padding: '22px' }, reveal(i * 80))),
          ],
          { maxWidth: '820px' },
        ),
      ]),
    ]),

    contact: chrome(c, [
      intro('CONTACT', 'Say hello.', 'Questions about the Orb, press or partnerships? We read every message.'),
      section('Channels', [
        column([
          grid(
            3,
            [
              ['Support', 'support@nova.example', 'mailto:support@nova.example'],
              ['Press', 'press@nova.example', 'mailto:press@nova.example'],
              ['Studio', 'Visit us in Copenhagen', c.href.about],
            ].map(([t, v, h], i) => card([text(t, { fontSize: '13px', color: ACCENT, opacity: '1' }), heading(v, 3, { fontSize: '20px' }), button('Open', h, 'ghost')], {}, reveal(i * 100))),
          ),
        ]),
      ]),
      spacer('40px'),
    ]),

    build: chrome(c, [
      intro('BEHIND THE BUILD', 'How this site was made.', 'Every part of this demo is normal NODEWEB project data. Open the workspaces to see each piece and change anything.'),
      section('Steps', [
        column([
          grid(
            2,
            [
              ['1. Pages and sections', 'Website Canvas: 10 pages, each built from sections, containers, cards, text, images and buttons. Select anything and edit it in Properties, including tablet and mobile styles.'],
              ['2. Scroll motion', 'Each element has a Motion setting (fade, slide, zoom) that plays on load or when it scrolls into view.'],
              ['3. The 3D scene', '3D workspace: the Orb is built from spheres, tori and a cylinder with glowing materials, plus a studio floor, three lights and a camera.'],
              ['4. Timeline', 'Timeline workspace: keyframe tracks spin the rings and float the body in a 12-second loop.'],
              ['5. Interactions', 'Node Graph workspace: “Hover → grow” scales the glass shell, “Scroll → camera” moves the camera closer as you scroll.'],
              ['6. Presets and export', 'Drag more sections, 3D objects and interactions from the Presets rail on the left, then publish from Export.'],
            ].map(([t, d], i) => card([heading(t, 3, { fontSize: '20px' }), text(d, { fontSize: '15px' })], {}, reveal((i % 2) * 100))),
          ),
        ]),
      ]),
      section('Images', [column([eyebrow('ASSETS'), text('The ten pictures are bundled images in the Assets workspace. Replace one there and every page that uses it updates.'), grid(5, (['orb-hero', 'orb-light-ring', 'orb-sketches', 'orb-colourways', 'nova-lab'] as DemoImage[]).map((k) => c.img(k, { height: '120px', borderRadius: '10px' })), { gap: '10px' })], { gap: '16px' })]),
    ]),
  };
}

/** The 3D scene: the Orb on a studio floor, three-point lighting and a camera with scroll dolly. */
function buildScene(doc: ProjectDocument): void {
  doc.animations.duration = 12;
  doc.animations.loop = true;
  doc.animations.autoplay = true;
  doc.scene.environment = { ...doc.scene.environment, background: '#07080c', exposure: 1.1, fog: { color: '#07080c', near: 9, far: 22 } };
  mesh(doc, 'cylinder', { name: 'Studio floor', position: { y: -0.02 }, params: { radiusTop: 9, radiusBottom: 9, height: 0.04, radialSegments: 96 }, material: { color: '#101219', metalness: 0.2, roughness: 0.8 }, castShadow: false, receiveShadow: true });
  light(doc, 'directional', { name: 'Key light', position: { x: 4, y: 6, z: 4 }, intensity: 1.8 });
  light(doc, 'point', { name: 'Fill light', position: { x: -4, y: 2.5, z: 3 }, color: '#bcd2ff', intensity: 10, castShadow: false });
  light(doc, 'spot', { name: 'Rim light', position: { x: 0, y: 4, z: -5 }, color: '#b48cff', intensity: 70, castShadow: false });
  light(doc, 'hemisphere', { name: 'Ambient', color: '#cfe0ff', groundColor: '#14141f', intensity: 0.45 });
  const { shell } = buildOrb(doc, { x: 0, y: 0, z: 0 });
  const cam = camera(doc, { name: 'Hero camera', position: { x: 0, y: 1.5, z: 8 }, pitch: 2, fov: 32, makeActive: true });
  interaction(doc, 'hover-grow', shell.id);
  interaction(doc, 'scroll-camera', cam.id);
}

/**
 * Build the demo document. `assets` must hold the ten demo images
 * (asset.name = "<key>.jpg"); images without an asset stay empty.
 */
export function buildDemoDocument(name: string = DEMO_PROJECT_NAME, assets: readonly Asset[] = []): ProjectDocument {
  const base = createEmptyProject(name);
  return applyValidated(base, (doc) => {
    doc.assets.push(...assets);
    doc.website.theme = { fontFamily: 'Inter, system-ui, sans-serif', background: '#07080c', text: '#e9ecf5', accent: '#7b61ff' };
    const byKey = new Map(assets.map((a) => [a.name.replace(/\.jpg$/, ''), a.id]));
    const home = doc.website.pages[0];
    home.title = 'NOVA Orb: light that listens';
    const pageOf: Record<PageKey, Page> = { home } as Record<PageKey, Page>;
    for (const [key, label] of Object.entries(PAGE_NAMES) as [Exclude<PageKey, 'home'>, string][]) {
      pageOf[key] = addPage(doc, label);
      pageOf[key].title = `${label} · NOVA Orb`;
    }
    const href = Object.fromEntries(Object.entries(pageOf).map(([k, p]) => [k, `/${p.slug}`])) as Record<PageKey, string>;
    const ctx: Ctx = { href, img: (key, style, props) => image(ALT[key], byKey.get(key) ?? '', style, props) };
    for (const [key, specs] of Object.entries(pages(ctx)) as [PageKey, ElementSpec[]][]) insertElementSpecs(doc, pageOf[key], specs, null);
    buildScene(doc);
  }).doc;
}

/**
 * Create the demo: load the bundled images, store their bytes in the
 * asset store and return the finished document (not yet saved).
 */
export async function createDemoDocument(name: string = DEMO_PROJECT_NAME, load: DemoImageLoader = fetchBundledImage): Promise<ProjectDocument> {
  const assets: Asset[] = [];
  for (const key of DEMO_IMAGES) {
    const fileName = `${key}.jpg`;
    const bytes = await load(fileName);
    const { asset, blob } = await describeFile(new File([bytes as unknown as BlobPart], fileName, { type: 'image/jpeg' }));
    await blobStore().put(asset.hash, blob);
    assets.push(asset);
  }
  return buildDemoDocument(name, assets);
}
