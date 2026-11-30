# NODE_CONTRACT.md — Node Lab definition contract

This is the contract every Node Lab node follows. It implements the proposal in `docs/NODE_SYSTEM.md` §11.3–§11.5 (PROPOSED, not yet approved as ND-1…ND-7). The code is the authority: `src/core/types.ts` (shapes), `src/core/registry.ts` (`validateDefinition`), `src/core/ports.ts` (connection rules), `src/core/params.ts` (setting validation), and `src/core/compile.ts` + `src/core/runtime.ts` (evaluation).

## 1. A node is one definition object

```ts
export const ClampNode = defineNode({
  type: 'logic.clamp',      // catalog id, stored in GraphNode.type
  typeVersion: 1,           // bump on breaking port/param changes (and add migrate)
  category: 'logic',        // input | d3 | animation | effects | logic | output (the app's NodeCategory)
  kind: 'value',            // source | value | frame | event | sink (§11.5)
  label: 'Clamp',
  description: 'Keeps a number between a minimum and a maximum.',
  icon: 'arrow-down-up',    // lucide-react name for the future palette
  keywords: ['limit', 'bound'],
  inputs:  [{ id: 'value', label: 'Value', type: 'float', required: true },
            { id: 'min', label: 'Min', type: 'float', default: 0 }, …],
  outputs: [{ id: 'result', label: 'Result', type: 'float' }],
  params:  [],
  docs: { whenToUse: '…', example: '…', performance?, troubleshooting?, compatibleWith? },
  provisional?: 'why the spec is not from NODE_SYSTEM yet',
  createState?: () => ({ … }),             // per-node state (Smooth, Random, Trigger, Time…)
  evaluate(ctx, inputs, params, state) { return { outputs: { result: … }, diagnostics?, settled? }; },
  migrate?(fromVersion, params) { return newParams; },
});
```

**Rules checked by `validateDefinition`** (the registry refuses a definition that breaks any of them and lists every problem):

- `type` matches `<category>.<camelCaseName>` and starts with its own category.
- `typeVersion` is an integer ≥ 1. A version above 1 requires `migrate`.
- `label`, `description`, `icon`, `docs.whenToUse` and `docs.example` are non-empty.
- Port ids are camelCase and unique within inputs and within outputs.
- Every port has a type. A param-typed port names an existing `select` param, and maps every option of that param.
- `input`-category nodes have no inputs. Every node except a `sink` has at least one output.
- An input id never equals a param id, because inline input values are stored in `params[inputId]` (G5).
- Number params need `min ≤ default ≤ max`. A `select` default must be one of its options. Option values must be unique. Text defaults must match their `pattern`.

## 2. Port types and connections (§11.4)

| Type | Value | Zero |
|---|---|---|
| `float` | number | `0` |
| `bool` | boolean | `false` |
| `vec2` / `vec3` / `vec4` | `number[]` of length 2/3/4 (colours are linear RGBA `vec4`) | all zeros |
| `trigger` | boolean, true only during the frame it fires | `false` |

| From → To | Allowed? |
|---|---|
| same type | yes |
| `bool` → `float` | yes, true = 1 and false = 0 |
| `trigger` → `float` | yes, 1 during the firing frame, else 0 |
| `trigger` → `bool` | yes |
| `float` → `vecN` | only into inputs flagged `acceptsBroadcast` (the number is copied to every component) |
| `float` → `bool` | **no**: “Use Compare.” |
| `vecN` → `float` / `vecM` | **no**: “Use Split Vector or Combine Vector.” |
| anything else | **no**, with a readable reason |

**Param-typed ports.** `type: { param: 'valueType', map: { float: 'float', vec3: 'vec3', … } }` gives the port the type selected by a setting (Blend, Switch, Split/Combine Vector, Distance). Ports can be hidden with `visibleWhen` (for example, Split Vector's `w` output exists only for size 4). Connecting to a hidden port is an `UNKNOWN_PORT` error. When a setting change makes an existing edge invalid, `pruneIncompatibleEdges` returns the edges to drop.

## 3. Settings (params)

Controls: `number`/`slider` (`min`, `max`, `step`, `integer`), `toggle`, `select` (`options`), `color` (sRGB hex `#rrggbb[aa]`) and `text` (`pattern`, `maxLength`). `validateParams(def, raw)` always returns a complete, valid param set plus diagnostics:

| Problem | Result | Code |
|---|---|---|
| wrong type / not an option / bad hex / non-finite | default | `INVALID_PARAM` (warning) |
| non-integer for an integer param | default | `PARAM_NOT_INTEGER` (warning) |
| outside `min..max` | clamped | `PARAM_OUT_OF_RANGE` (warning) |
| invalid inline value for an unconnected input | port default | `INVALID_INLINE_VALUE` (warning) |
| unknown key | ignored (but preserved in the stored graph) | `UNKNOWN_PARAM` (info) |

Settings and inline values are plain JSON (numbers, booleans, strings and number arrays), so graphs serialize without loss.

## 4. Evaluation (`evaluate`)

- **Pure.** It reads only `ctx`, `inputs`, `params` and its own `state`; no globals, DOM, clock or `Math.random`. Input nodes read `ctx.input` (an `InputSnapshot`), which the host fills once per frame (`src/runtime/inputCapture.ts` in a browser, `createInput()` in tests).
- **Gets clean values.** Inputs are already type-converted. Unconnected inputs get their inline value or the type's zero. Required inputs are always connected, because otherwise the node is inactive and never runs.
- **Returns every declared (visible) output, with the declared type.** The runtime replaces a wrong-typed output with zero (`BAD_OUTPUT`) and a NaN/±Infinity with 0 (`NON_FINITE` warning). If `evaluate` throws, the runtime zeroes its outputs and reports `EVALUATION_FAILED`, so one broken node never stops the graph.
- **Reports problems as diagnostics** (`{ severity, code, message, portId?, paramId? }`) with a message a non-programmer can act on.
- **Frame nodes** return `settled: true` when nothing will change until their inputs change (Smooth near its target, for example).

## 5. Graph compilation (`compileGraph`)

The steps are deterministic and never throw:

1. Reject bad edges: `DUPLICATE_EDGE_ID`, `DANGLING_EDGE`, `MISSING_TYPE_EDGE`, `SELF_LOOP`, `UNKNOWN_PORT`, `TYPE_MISMATCH`, `FAN_IN` (one edge per input; hint “use Blend or Switch”) and `DUPLICATE_EDGE`.
2. Unknown node types (`MISSING_NODE_TYPE`) and versions newer than the registry (`FUTURE_NODE_VERSION`) become inactive placeholders. Their data is preserved.
3. **Cycles** are found with Tarjan's SCC algorithm and reported once per cycle (`CYCLE`). Nodes on a cycle are inactive, so evaluation can never loop.
4. **Order** is Kahn's topological sort with ties broken by node id (TD-004 rule 2), so the same graph always runs in the same order.
5. `REQUIRED_INPUT` (unconnected required input) and `UPSTREAM_INACTIVE` deactivate nodes. Inactive nodes output zeros.

## 6. Runtime (`createRuntime(registry, graph)`)

`step({ delta, input })` evaluates the active nodes in order. A node runs when:

| Kind | Runs |
|---|---|
| `input`-category source | every step |
| constant `source` (Number, Vector, Color) | after a (re)compile only |
| `value` / `event` | when an input value changed (memoized). An unchanged output does not dirty downstream nodes. |
| `frame` | every step until it reports `settled` and its inputs are unchanged |
| a node whose `trigger` output fired | again on the next step, so a pulse lasts exactly one frame |

Negative or non-finite `delta` counts as 0. State lives in the runtime instance per node, never in module globals. `setParams` and `setGraph` recompile and keep the state of nodes whose type is unchanged.

## 7. Serialization (`serializeGraph` / `parseGraph`)

- Graph JSON: `{ nodes: [{ id, type, typeVersion, category, params, position, collapsed }], edges: [{ id, source, sourcePort, target, targetPort }] }`. This is the NODEWEB schema-v1 `nodeGraph` shape plus `typeVersion` (G7/ND-1).
- `parseGraph` throws `GraphFormatError` (with a path per problem) only for structurally broken data. A missing `typeVersion` is read as 1 (schema-v1 files). Unknown node types and unknown params are preserved untouched. Older node versions are migrated with `migrate()` (reported as `NODE_MIGRATED` info).
- A graph survives `serialize → parse → serialize` byte-for-byte (tested for every node and every example).

## 8. Registry (`createRegistry`)

`register` (validates, and throws `InvalidNodeDefinitionError` or `DuplicateNodeTypeError`), `get`, `has`, `list` (sorted), `byCategory`, `search` (label, type, keywords and port labels), `versionOf` and `exportMetadata` (JSON-only, function-free).

## 9. Status rules (manifest and inventory)

Statuses are derived from a real Vitest run by `tools/export-manifest.ts`, never typed by hand:

| Status | Meaning |
|---|---|
| NOT STARTED | In the catalog; no code. A reason is recorded. |
| IMPLEMENTING | Code in progress (not used by the tools; for manual tracking only). |
| IMPLEMENTED | Registered definition; no test results for it. |
| TESTING | At least one of its tests failed. |
| TESTED | Its own test file **and** its conformance-suite tests all pass, but the README is missing. |
| COMPLETE | TESTED + README.md present. |
| BLOCKED | In the catalog; cannot be built in the lab yet. The blocker is recorded. |

`tools/validate-manifest.ts` fails if any node is COMPLETE or TESTED without passing tests, COMPLETE without a README, or out of date with its definition.

## 10. Every node ships with

- `<Name>.node.ts`: the definition. It is self-contained and imports only from `src/core/`.
- `<Name>.test.ts`: node-specific behaviour, covering correct outputs, defaults, boundaries, edge cases and state.
- The shared conformance suite (`tests/core/conformance.test.ts`), run for every node: typed finite default outputs, determinism, serialization round-trip, wrongly typed settings, invalid inline values, missing required inputs, type-mismatch rejection, accepted matching connections, and docs present.
- `README.md`, generated from the definition (`pnpm readmes`; `pnpm readmes:check` fails on drift).

## 11. Adding a node

1. Create `src/nodes/<group>/<Name>/<Name>.node.ts` using `defineNode`.
2. Add one `entry(...)` line to `src/nodes/index.ts`. Registration is explicit; there is no auto-discovery.
3. Write `<Name>.test.ts`.
4. Run `pnpm readmes`, then `pnpm manifest`, then `pnpm check`.
