/** Insert an interaction template (editable catalog nodes) for a chosen target. */
import { useMemo, useState } from 'react';
import type { Vec2 } from '../../core/document/types';
import { useDocumentStore } from '../../core/store/documentStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { useToastStore } from '../../core/store/toastStore';
import { insertTemplate, TEMPLATES, templateTargets } from '../../engine/templates';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { cn } from '../../ui/cn';

export function TemplatesDialog({ origin, onClose, initialTemplateId }: { origin: Vec2; onClose: () => void; initialTemplateId?: string }) {
  const doc = useDocumentStore((s) => s.document);
  const selection = useSessionStore((s) => s.selection);
  const [templateId, setTemplateId] = useState(TEMPLATES.some((t) => t.id === initialTemplateId) ? initialTemplateId! : TEMPLATES[0].id);
  const template = TEMPLATES.find((t) => t.id === templateId)!;
  const targets = useMemo(() => (doc ? templateTargets(doc, template.target) : []), [doc, template]);
  const preferred = selection?.kind === 'object' && targets.some((o) => o.id === selection.id) ? selection.id : targets[0]?.id;
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const target = picked && targets.some((o) => o.id === picked) ? picked : preferred;

  const insert = () => {
    if (!target) return;
    let ids: string[] = [];
    try {
      useDocumentStore.getState().updateDocument((d) => {
        ids = insertTemplate(d, templateId, target, origin);
      });
    } catch (error) {
      useToastStore.getState().push('error', (error as Error).message);
      return;
    }
    useSessionStore.getState().selectMany('node', ids);
    useToastStore.getState().push('success', `Inserted “${template.label}”. Press Play to try it.`);
    onClose();
  };

  return (
    <Dialog
      title="Insert interaction"
      onClose={onClose}
      width="md"
      testId="templates-dialog"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!target} onClick={insert}>
            Insert
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ul className="flex flex-col gap-1" role="listbox" aria-label="Templates">
          {TEMPLATES.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                role="option"
                aria-selected={t.id === templateId}
                className={cn(
                  'w-full rounded-control border px-3 py-2 text-left',
                  t.id === templateId ? 'border-accent bg-accent-soft' : 'border-border-base hover:bg-hover',
                )}
                onClick={() => setTemplateId(t.id)}
              >
                <span className="block text-sm text-text-primary">{t.label}</span>
                <span className="block text-xs text-text-muted">{t.description}</span>
              </button>
            </li>
          ))}
        </ul>
        <label className="flex items-center gap-2 text-sm text-text-secondary">
          Target {template.target === 'camera' ? 'camera' : 'object'}
          <select
            aria-label="Template target"
            className="flex-1 rounded-control border border-border-base bg-canvas px-2 py-1 text-text-primary"
            value={target ?? ''}
            onChange={(e) => setPicked(e.target.value)}
            disabled={!targets.length}
          >
            {targets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        {!targets.length && (
          <p className="text-xs text-warning">
            Add a {template.target === 'camera' ? 'camera' : template.target === 'mesh' ? 'mesh' : '3D object'} in the 3D workspace first.
          </p>
        )}
      </div>
    </Dialog>
  );
}
