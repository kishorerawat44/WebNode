# Website Builder

The workspace is **Canvas** (`src/workspaces/canvas/`). Element logic lives in `src/website/`.

## Model

A site has `pages[]`. Each page holds a flat `elements[]` list, with `root` ids and per-element `children` ids. Element types:
- section, container, heading, text, image, button, link
- navigation, card, scene3d (embeds the 3D scene), video, spacer

Only containers (section, container, card, navigation) accept children. Moves that would create a cycle are refused.

## Styles

- **Whitelist:** styles are a whitelist of CSS properties (`src/website/styleKeys.ts`). Values are sanitized: no `url()`, `expression`, `;`, braces or comments.
- **Layout:** display, flex direction, wrap, justify, align, gap and grid columns.
- **Spacing and size:** padding, margin, width, height and max width.
- **Typography:** size, weight, line height, letter spacing, alignment and colour.
- **Appearance:** background, border, radius, opacity and object fit.
- **Responsive:** desktop is the base style. Tablet (834 px) and mobile (390 px) store **overrides only**. Properties shows where each value comes from and offers a "reset to inherited" button. The export emits real media queries.
- **Site theme:** body background, text colour and font family. Edit it in Properties when nothing is selected.

## The 3D scene on a page

The 3D scene (3D workspace) appears on the website **only inside a 3D Scene element**. Add one with Canvas → Add element → 3D Scene; it is 100% wide and 480 px tall by default. It renders through the scene's active camera. Preview shows a hint, with an **Add 3D Scene to this page** button, when the project has 3D objects but the page has no 3D Scene element.

## Safety

- Links go through `safeHref`, which allows http(s), mailto, tel, relative paths and anchors. Anything else becomes `#`.
- Media sources go through `safeMediaSrc`.
- Text is escaped on export.

## Editing

- **Canvas toolbar:** insert elements (they go into the selected container, or after the selection), switch pages (add, rename, delete; slugs are unique) and switch breakpoints.
- **Element actions:** click to select, shift-click to multi-select. The context menu offers move up/down, duplicate (deep, with new ids) and delete.
- **Properties:** edits content and per-breakpoint styles.
- **Undo:** every change is one undo step.

## Tests

`src/website/website.test.tsx` covers:
- Element ops, styles and safety.
- The canvas UI (add, select, reorder, duplicate, delete).
- Breakpoints and pages.
- Properties editing.
- The site theme.

## Limitations

- No drag-and-drop reordering on the canvas or in the outline. Reorder with the menu or buttons.
- No custom CSS classes, fonts or CMS data.
- The theme `accent` field exists in the model but is not used yet, so it has no UI.
