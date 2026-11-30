/** Inspector for a graph node or comment: documentation, params and live values. */
import type { ProjectDocument } from '../../core/document/types';
import type { ParamValue } from '../../engine/lab';
import { nodePorts } from '../../engine/graphOps';
import { CATEGORY_LABELS } from '../../engine/registry';
import { editorRuntime, useRuntimeStore } from '../../runtime/editorRuntime';
import { Row, Section, TextField } from '../../ui/fields';
import { ParamField } from '../nodeeditor/ParamField';
import { formatMs, formatValue } from '../nodeeditor/format';
import { setCommentText } from '../nodeeditor/actions';

export function NodeProperties({ doc, id }: { doc: ProjectDocument; id: string }) {
  useRuntimeStore((s) => s.version);
  const node = doc.nodeGraph.nodes.find((n) => n.id === id);
  const comment = doc.nodeGraph.comments.find((c) => c.id === id);
  if (comment) {
    return (
      <Section title="Comment">
        <Row label="Text">
          <TextField label="Comment text" value={comment.text} maxLength={2000} onCommit={(v) => setCommentText(comment.id, v)} />
        </Row>
      </Section>
    );
  }
  if (!node) return null;
  const { inputs, outputs, def } = nodePorts(node);
  const controller = editorRuntime.runtime?.graph;
  const values = controller?.outputs(node.id);
  const received = controller?.inputs(node.id);
  const diags = controller?.diagnostics().filter((d) => d.nodeId === node.id) ?? [];
  if (!def) {
    return <p className="p-3 text-xs text-danger">Unknown node type “{node.type}”. It is kept in the file but cannot run.</p>;
  }
  return (
    <div data-testid="node-properties">
      <Section title={`${CATEGORY_LABELS[def.category]} node`}>
        <p className="text-sm font-medium text-text-primary">{def.label}</p>
        <p className="mt-0.5 text-xs text-text-secondary">{def.description}</p>
        <p className="mt-1.5 text-[11px] text-text-muted">
          <strong className="text-text-secondary">When to use:</strong> {def.docs.whenToUse}
        </p>
        <p className="mt-1 text-[11px] text-text-muted">
          <strong className="text-text-secondary">Example:</strong> {def.docs.example}
        </p>
      </Section>
      {def.params.length > 0 && (
        <Section title="Settings">
          <div className="flex flex-col gap-1">
            {def.params.map((spec) => (
              <ParamField key={spec.id} nodeId={node.id} spec={spec} value={(node.params as Record<string, ParamValue>)[spec.id]} />
            ))}
          </div>
        </Section>
      )}
      <Section title="Debug">
        {inputs.map((p) => (
          <Row key={`i-${p.id}`} label={`→ ${p.label}`}>
            <span className="truncate font-mono text-[11px] text-text-primary">{formatValue(received?.[p.id])}</span>
          </Row>
        ))}
        {outputs.map((p) => (
          <Row key={`o-${p.id}`} label={`${p.label} →`}>
            <span className="truncate font-mono text-[11px] text-text-primary">{formatValue(values?.[p.id])}</span>
          </Row>
        ))}
        <Row label="Evaluate time">
          <span className="font-mono text-[11px] text-text-muted">{formatMs(controller?.nodeTime(node.id))}</span>
        </Row>
        {diags.map((d, i) => (
          <p key={i} className={`mt-1 text-[11px] ${d.severity === 'error' ? 'text-danger' : d.severity === 'warning' ? 'text-warning' : 'text-text-muted'}`}>
            {d.message}
          </p>
        ))}
        {def.docs.troubleshooting?.map((t, i) => (
          <p key={`t-${i}`} className="mt-1 text-[11px] text-text-muted">
            Tip: {t}
          </p>
        ))}
      </Section>
    </div>
  );
}
