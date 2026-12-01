/**
 * Website section presets: drag onto the Canvas (or click +). Each one is
 * a normal element tree with responsive styles and scroll motion; images
 * are empty image elements that ask for a picture in Properties.
 */
import type { SectionPreset } from './types';
import { ACCENT, button, card, column, eyebrow, footer, grid, heading, image, nav, reveal, row, scene3d, section, text } from './specKit';

const preset = (id: string, label: string, description: string, specs: SectionPreset['specs']): SectionPreset => ({ kind: 'section', id, label, description, specs });

export const SECTION_PRESETS: readonly SectionPreset[] = [
  preset('section.navbar', 'Navigation bar', 'Brand, links and a call-to-action button.', () => [
    nav(
      'BRAND',
      [
        ['Features', '#'],
        ['Pricing', '#'],
        ['About', '#'],
      ],
      ['Get started', '#'],
    ),
  ]),
  preset('section.hero', 'Hero', 'Big headline, intro text and two buttons.', () => [
    section(
      'Hero',
      [
        column(
          [
            eyebrow('NEW RELEASE', { motion: 'fade-in' }),
            heading('Make something people remember', 1, { maxWidth: '820px' }, { motion: 'fade-up', motionTrigger: 'load', motionDelay: 100 }),
            text('A short sentence that explains what you offer and why it matters.', {}, { motion: 'fade-up', motionTrigger: 'load', motionDelay: 250 }),
            row([button('Get started', '#'), button('Learn more', '#', 'ghost')], {}, undefined, 'Buttons'),
          ],
          { alignItems: 'flex-start', gap: '22px' },
        ),
      ],
      { minHeight: '560px', justifyContent: 'center' },
    ),
  ]),
  preset('section.hero3d', 'Hero with 3D', 'Headline next to the live 3D scene.', () => [
    section(
      'Hero 3D',
      [
        column(
          [
            row(
              [
                column(
                  [
                    eyebrow('INTERACTIVE 3D'),
                    heading('Your product, in real 3D', 1, {}, { motion: 'fade-up', motionTrigger: 'load' }),
                    text('Drag a 3D preset into the 3D workspace to fill the scene on the right.', {}, { motion: 'fade-up', motionTrigger: 'load', motionDelay: 150 }),
                    button('Explore', '#'),
                  ],
                  { maxWidth: '520px', margin: '0px', alignItems: 'flex-start' },
                  'Copy',
                ),
                scene3d('520px', { width: '560px' }, { motion: 'zoom-in', motionTrigger: 'load', motionDelay: 200 }),
              ],
              { justifyContent: 'space-between', gap: '40px', flexWrap: 'wrap' },
              { mobile: { flexDirection: 'column' } },
              'Split',
            ),
          ],
        ),
      ],
      { minHeight: '620px', justifyContent: 'center' },
    ),
  ]),
  preset('section.features', 'Features', 'Three feature cards in a responsive grid.', () => [
    section('Features', [
      column([
        eyebrow('FEATURES', reveal()),
        heading('Everything you need', 2, {}, reveal(80)),
        grid(
          3,
          [
            ['Fast', 'Loads instantly and feels smooth on every device.'],
            ['Beautiful', 'Cinematic visuals and motion that tell your story.'],
            ['Simple', 'Edit everything visually, no code required.'],
          ].map(([t, d], i) => card([heading(t, 3), text(d, { fontSize: '15px' })], {}, reveal(150 + i * 120))),
        ),
      ]),
    ]),
  ]),
  preset('section.stats', 'Stats', 'Four big numbers with labels.', () => [
    section('Stats', [
      column([
        grid(
          4,
          [
            ['98%', 'Happy customers'],
            ['24/7', 'Support'],
            ['120+', 'Countries'],
            ['4.9', 'Average rating'],
          ].map(([n, l], i) => card([heading(n, 2, { color: ACCENT }), text(l, { fontSize: '14px' })], { textAlign: 'center', alignItems: 'center' }, reveal(i * 100, 'zoom-in'))),
        ),
      ]),
    ], { padding: '64px 48px' }),
  ]),
  preset('section.gallery', 'Image gallery', 'Three images; pick each picture in Properties.', () => [
    section('Gallery', [
      column([
        heading('Gallery', 2, {}, reveal()),
        grid(3, [0, 1, 2].map((i) => image(`Gallery image ${i + 1}`, '', { height: '260px' }, reveal(i * 120, 'zoom-in')))),
      ]),
    ]),
  ]),
  preset('section.split', 'Image + text', 'A picture beside a short story.', () => [
    section('Image and text', [
      column([
        grid(2, [
          image('Feature image', '', { height: '380px' }, reveal(0, 'slide-right')),
          column([eyebrow('OUR STORY'), heading('Designed with care', 2), text('Tell the story behind your product, your team or your process.'), button('Read more', '#', 'ghost')], { justifyContent: 'center', alignItems: 'flex-start', margin: '0px' }, 'Copy'),
        ], { gap: '48px', alignItems: 'center' }),
      ]),
    ]),
  ]),
  preset('section.testimonials', 'Testimonials', 'Three customer quotes.', () => [
    section('Testimonials', [
      column([
        heading('Loved by our customers', 2, { textAlign: 'center' }, reveal()),
        grid(
          3,
          [
            ['“It changed how we present our work.”', 'Aisha K., Studio lead'],
            ['“Our visitors stay twice as long.”', 'Marco R., Founder'],
            ['“Beautiful, fast and easy to edit.”', 'Lena W., Designer'],
          ].map(([q, a], i) => card([text(q, { fontSize: '18px', opacity: '1' }), text(a, { fontSize: '14px', color: ACCENT, opacity: '1' })], {}, reveal(i * 120))),
        ),
      ]),
    ]),
  ]),
  preset('section.pricing', 'Pricing', 'Three plans; the middle one is highlighted.', () => [
    section('Pricing', [
      column([
        heading('Simple pricing', 2, { textAlign: 'center' }, reveal()),
        grid(
          3,
          [
            ['Starter', '$9', 'For personal projects', false],
            ['Pro', '$29', 'For growing teams', true],
            ['Studio', '$79', 'For agencies', false],
          ].map(([name, price, desc, hot], i) =>
            card(
              [heading(String(name), 3), heading(String(price), 2, { color: ACCENT }), text(String(desc), { fontSize: '15px' }), button('Choose plan', '#', hot ? 'primary' : 'ghost')],
              hot ? { border: `2px solid ${ACCENT}` } : {},
              reveal(i * 120),
            ),
          ),
        ),
      ]),
    ]),
  ]),
  preset('section.team', 'Team', 'Three team members with photos.', () => [
    section('Team', [
      column([
        heading('Meet the team', 2, {}, reveal()),
        grid(
          3,
          [
            ['Alex Morgan', 'Founder'],
            ['Priya Shah', 'Design'],
            ['Sam Lee', 'Engineering'],
          ].map(([n, r], i) => card([image(`${n} portrait`, '', { height: '220px' }), heading(n, 3), text(r, { fontSize: '14px', color: ACCENT, opacity: '1' })], { padding: '16px' }, reveal(i * 120))),
        ),
      ]),
    ]),
  ]),
  preset('section.faq', 'FAQ', 'Common questions with answers.', () => [
    section('FAQ', [
      column(
        [
          heading('Questions & answers', 2, {}, reveal()),
          ...[
            ['How do I get started?', 'Create a project, then drag presets onto the canvas and the 3D view.'],
            ['Can I use my own images?', 'Yes. Import them in Assets and pick them on any image element.'],
            ['Does it work on phones?', 'Every preset has tablet and mobile styles.'],
          ].map(([q, a], i) => card([heading(q, 3, { fontSize: '19px' }), text(a, { fontSize: '15px' })], { padding: '22px' }, reveal(i * 80))),
        ],
        { maxWidth: '820px' },
      ),
    ]),
  ]),
  preset('section.cta', 'Call to action', 'A bold band with a button.', () => [
    section(
      'Call to action',
      [
        column(
          [heading('Ready to begin?', 2, { textAlign: 'center' }, reveal(0, 'zoom-in')), text('Join thousands of creators building in 3D.', { textAlign: 'center', margin: '0px auto' }), row([button('Start free', '#')], { justifyContent: 'center' })],
          { alignItems: 'center' },
        ),
      ],
      { background: 'linear-gradient(135deg, rgba(108, 140, 255, 0.25), rgba(255, 106, 213, 0.18))', borderRadius: '24px', margin: '24px 48px' },
      { mobile: { margin: '16px' } },
    ),
  ]),
  preset('section.contact', 'Contact', 'Email, phone and address cards.', () => [
    section('Contact', [
      column([
        heading('Get in touch', 2, {}, reveal()),
        grid(
          3,
          [
            ['Email', 'hello@example.com', 'mailto:hello@example.com'],
            ['Phone', '+1 555 010 200', 'tel:+1555010200'],
            ['Visit', '1 Market Street', '#'],
          ].map(([t, v, h], i) => card([text(t, { fontSize: '13px', color: ACCENT, opacity: '1' }), heading(v, 3, { fontSize: '20px' }), button('Open', h, 'ghost')], {}, reveal(i * 100))),
        ),
      ]),
    ]),
  ]),
  preset('section.footer', 'Footer', 'Brand, tagline and links.', () => [
    footer('BRAND', 'Made with NODEWEB.', [
      ['Home', '/'],
      ['Privacy', '#'],
      ['Contact', '#'],
    ]),
  ]),
];
