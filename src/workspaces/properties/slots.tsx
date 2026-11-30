/**
 * Inspector slots for selection kinds whose editors live with their
 * workspaces (website elements, assets).
 */
import type { ProjectDocument } from '../../core/document/types';
import { findElement } from '../../core/document/queries';
import { AssetProperties } from '../assets/AssetProperties';

export function ElementPropertiesSlot({ doc, id }: { doc: ProjectDocument; id: string }) {
  const found = findElement(doc, id);
  return <p className="p-3 text-xs text-text-muted">{found ? `${found.element.name} (${found.element.type})` : 'Element not found.'}</p>;
}

export function AssetPropertiesSlot({ doc, id }: { doc: ProjectDocument; id: string }) {
  return <AssetProperties doc={doc} id={id} />;
}
