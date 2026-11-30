/** Resizable comment frame for annotating groups of nodes. */
import { memo, useState } from 'react';
import { NodeResizer, type Node, type NodeProps } from '@xyflow/react';
import { useDocumentStore } from '../../core/store/documentStore';
import { resizeComment, setCommentColor, setCommentText } from './actions';

export type CommentFlowNode = Node<{ commentId: string }, 'comment'>;

const COLORS = ['#e0a43b', '#22d3ee', '#34d399', '#f472b6', '#8b9cff', '#a7adba'];

function CommentNodeViewImpl({ data, selected }: NodeProps<CommentFlowNode>) {
  const comment = useDocumentStore((s) => s.document?.nodeGraph.comments.find((c) => c.id === data.commentId));
  const beginEdit = useDocumentStore((s) => s.beginEdit);
  const commitEdit = useDocumentStore((s) => s.commitEdit);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  if (!comment) return null;

  return (
    <div
      className="h-full w-full rounded-overlay border text-xs"
      style={{ borderColor: comment.color, background: `color-mix(in srgb, ${comment.color} 9%, transparent)` }}
      data-testid="graph-comment"
      onDoubleClick={() => {
        setDraft(comment.text);
        setEditing(true);
      }}
    >
      <NodeResizer
        isVisible={selected}
        minWidth={120}
        minHeight={60}
        color={comment.color}
        onResizeStart={() => beginEdit('Resize comment')}
        onResize={(_, p) => resizeComment(comment.id, p)}
        onResizeEnd={() => commitEdit()}
      />
      <div className="flex items-start gap-1 px-2 py-1.5">
        {editing ? (
          <textarea
            autoFocus
            aria-label="Comment text"
            className="nodrag nowheel min-h-12 flex-1 resize-none rounded-control border border-border-base bg-canvas p-1 text-text-primary focus:outline-none"
            value={draft}
            maxLength={2000}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') setEditing(false);
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.blur();
            }}
            onBlur={() => {
              setEditing(false);
              if (draft !== comment.text) setCommentText(comment.id, draft);
            }}
          />
        ) : (
          <p className="flex-1 whitespace-pre-wrap font-medium text-text-primary" title="Double-click to edit">
            {comment.text}
          </p>
        )}
        {selected && !editing && (
          <div className="nodrag flex gap-0.5">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Comment colour ${c}`}
                className="size-3 rounded-full border border-canvas"
                style={{ background: c }}
                onClick={() => setCommentColor(comment.id, c)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export const CommentNodeView = memo(CommentNodeViewImpl);
