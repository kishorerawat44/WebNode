/** Where an asset is used (pure; shared by the app, the agent tools and the MCP server). */
import type { ProjectDocument } from '../document/types';

export interface AssetUsage {
  kind: 'texture' | 'normalMap' | 'lightMap' | 'model' | 'element';
  ownerId: string;
  ownerName: string;
}

export function assetUsages(doc: ProjectDocument, assetId: string): AssetUsage[] {
  const out: AssetUsage[] = [];
  for (const o of doc.scene.objects) {
    if (o.material?.map === assetId) out.push({ kind: 'texture', ownerId: o.id, ownerName: o.name });
    if (o.material?.normalMap === assetId) out.push({ kind: 'normalMap', ownerId: o.id, ownerName: o.name });
    if (o.material?.lightMap === assetId) out.push({ kind: 'lightMap', ownerId: o.id, ownerName: o.name });
    if (o.model?.assetId === assetId) out.push({ kind: 'model', ownerId: o.id, ownerName: o.name });
  }
  for (const page of doc.website.pages) {
    for (const el of page.elements) {
      if (el.props.assetId === assetId) out.push({ kind: 'element', ownerId: el.id, ownerName: el.name });
    }
  }
  return out;
}
