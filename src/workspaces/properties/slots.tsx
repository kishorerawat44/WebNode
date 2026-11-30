/**
 * Inspector slots for selection kinds whose editors live with their
 * workspaces (website elements, assets).
 */
import type { ProjectDocument } from '../../core/document/types';
import { ElementProperties } from '../canvas/ElementProperties';
import { AssetProperties } from '../assets/AssetProperties';

export function ElementPropertiesSlot({ doc, id }: { doc: ProjectDocument; id: string }) {
  return <ElementProperties doc={doc} id={id} />;
}

export function AssetPropertiesSlot({ doc, id }: { doc: ProjectDocument; id: string }) {
  return <AssetProperties doc={doc} id={id} />;
}
