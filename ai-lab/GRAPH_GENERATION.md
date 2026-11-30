# GRAPH_GENERATION.md

## 1. What the AI must return (draft format, version 1)

```json
{
  "version": 1,
  "graph": {
    "nodes": [
      { "id": "scroll", "type": "input.scrollProgress", "params": { "scope": "page" } },
      { "id": "clamp",  "type": "logic.clamp",          "params": { "min": 0.1, "max": 0.4 } },
      { "id": "map",    "type": "logic.mapRange",       "params": { "fromMin": 0.1, "fromMax": 0.4, "toMin": 0, "toMax": 1, "clamp": false, "interpolation": "linear" } }
    ],
    "edges": [
      { "id": "e1", "source": "scroll", "sourcePort": "progress", "target": "clamp", "targetPort": "value" },
      { "id": "e2", "source": "clamp",  "sourcePort": "result",   "target": "map",   "targetPort": "value" }
    ]
  },
  "outputs": [{ "nodeId": "map", "port": "result", "label": "opacity" }],
  "explanation": "Scroll between 10% and 40% fades the heading in."
}
```

Or, when the catalog cannot do it: `{"version": 1, "unsupported": true, "explanation": "…"}`.

Inline values for optional inputs go in `params` under the **input id** (Node Lab LD-8), e.g. Compare `"b": 0.5`.

## 2. What generateGraph returns

```ts
{
  graph: {
    format: 'nodeweb-ai-lab/graph', version: 1,
    graph: { nodes: [{ id, type, typeVersion, category, params, position, collapsed }], edges: [...] }, // exact Node Lab schema
    outputs: [{ nodeId, port, label }],
    meta: { title, prompt, provider, recipe }
  } | null,                     // null unless valid
  validation: { valid, errors: ValidationError[], warnings: string[] },
  explanation: string,          // AI explanation, or why it failed (with remaining errors)
  warnings: string[],           // unsupported features, fence removal, ignored currentGraph, engine warnings
  details: { provider, intent, plan, relevantNodes, attempts[], repaired, providerError? }
}
```

`ValidationError = { type, message, nodeId?, edgeId?, port?, param?, path?, hint? }`.

## 3. Prompt system

Parts are separate and always in this order:

| Part | Message | Contents |
|---|---|---|
| System instructions | system | role, 12 numbered rules, response format. Never contains user text. |
| Catalog context | user | only the relevant nodes (≤ 10 by default; planned nodes always included): id, name, category, kind, version, description, inputs (type, REQUIRED/default, broadcast, visibility), outputs, params (default, range, options, "ALWAYS SET EXPLICITLY"), when to use, example |
| Connection rules | user | allowed conversions generated from `canConnect`, rejected examples, one connection per input, no cycles |
| Request analysis | user | concepts, amounts, ranges, keys, colours, NOT AVAILABLE features |
| Graph plan | user | validated suggestion (JSON) or `{"none": true}` |
| Current graph | user | optional, compact draft JSON |
| User request | user | fenced as data; back-tick fences inside it are neutralised |
| Validation feedback | user (repair) | numbered errors with type, location and fix hint |
| Catalog (repair) | user (repair) | exact definitions of nodes used, mentioned in errors, or relevant |
| Repair instructions | user (repair) | fix all errors, keep the rest, return the full JSON only |

Relevant-node selection (`selectRelevantNodes`): concept → node map, word overlap with labels/keywords/descriptions, +10 for planned nodes, small bonus for utility nodes (Math, Map Range, Vector).

## 4. Validation errors

| Type | Raised when |
|---|---|
| `MALFORMED_JSON` | not JSON, prose around JSON, arrays, empty |
| `INVALID_SCHEMA` | missing/extra fields, wrong field types, missing version |
| `UNSUPPORTED_VERSION` | version ≠ 1, or a node `typeVersion` newer than the catalog |
| `UNSUPPORTED_REQUEST` | the AI answered `unsupported: true` |
| `UNSAFE_CONTENT` | code / markup / shell / paths / `__proto__` in graph data; markup in the explanation |
| `LIMIT_EXCEEDED` | response size, node/edge/output count, chain depth |
| `EMPTY_GRAPH` | no nodes |
| `INVALID_ID` | node/edge id not `^[A-Za-z][A-Za-z0-9_-]{0,63}$` |
| `DUPLICATE_NODE_ID` / `DUPLICATE_EDGE_ID` | repeated ids |
| `UNKNOWN_NODE_TYPE` | type not in the catalog (with closest real types as hint) |
| `MISSING_NODE` | edge points to a node id that does not exist |
| `UNKNOWN_PORT` | port id does not exist with the node's current settings (lists valid ports) |
| `TYPE_MISMATCH` | `canConnect` refuses the pair (e.g. vec2 → bool) |
| `INVALID_CONNECTION` | second connection into one input, duplicate connection |
| `CYCLE` | loops and self-connections |
| `MISSING_REQUIRED_INPUT` | required input unconnected |
| `INVALID_PARAM` | wrong type, out of range, not integer, bad option, bad colour, bad inline value |
| `UNKNOWN_PARAM` | setting id the node does not have (lists valid ones) |
| `MISSING_REQUIRED_PARAM` | type-selecting setting (`valueType`, `size`) omitted while its ports are connected |
| `INVALID_OUTPUT` / `NO_OUTPUT` | outputs refer to missing nodes/ports, or none declared |
| `UNUSED_NODE` | node with no connections that is not an output |
| `DEAD_END` | node whose result goes nowhere and is not an output |

Stages stop early only when later checks would be meaningless (bad JSON, schema, unsafe content, limits); otherwise all errors are collected in one pass so a single repair round can fix several.

## 5. Repair

`repair/generateWithRepair`: generate → validate → (invalid) send the previous answer + errors + relevant catalog entries → validate … at most **3 repairs** (4 provider calls total; `maxRepairAttempts` is clamped to 0..3). Stops immediately on success, on `UNSUPPORTED_REQUEST`, or on a provider error. Repair calls use temperature ≤ 0.1. If still invalid, `graph` is `null` and `explanation` lists the remaining errors.

## 6. Complexity control

- Recipes build the minimal chain (e.g. one axis unless both are asked for; Smooth only when "smooth" is requested).
- `UNUSED_NODE` / `DEAD_END` reject redundant nodes; limits cap size and depth.
- Rule 6 of the system prompt asks for the simplest graph.
