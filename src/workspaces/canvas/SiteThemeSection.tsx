/**
 * Site-wide theme (body background, text colour, font). Rendered by the
 * canvas (PageView) and by the exported stylesheet (buildStylesheet).
 */
import { useDocumentStore } from '../../core/store/documentStore';
import type { ProjectDocument } from '../../core/document/types';
import { ColorField, Row, Section, TextField } from '../../ui/fields';

export function SiteThemeSection({ doc }: { doc: ProjectDocument }) {
  const t = doc.website.theme;
  const set = (patch: Partial<typeof t>) =>
    useDocumentStore.getState().updateDocument((d) => {
      Object.assign(d.website.theme, patch);
    });
  return (
    <Section title="Site theme">
      <Row label="Background">
        <ColorField label="Site background" value={t.background || '#0d0e12'} onCommit={(v) => set({ background: v })} />
      </Row>
      <Row label="Text">
        <ColorField label="Site text colour" value={t.text || '#ffffff'} onCommit={(v) => set({ text: v })} />
      </Row>
      <Row label="Font">
        <TextField label="Site font family" value={t.fontFamily} maxLength={120} onCommit={(v) => set({ fontFamily: v })} />
      </Row>
    </Section>
  );
}
