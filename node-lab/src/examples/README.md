# Examples

Each example is a real graph built only from implemented nodes (`build(registry)`). Every one is compiled, serialized, run and checked by `tests/examples/examples.test.ts`. The build smoke test (`pnpm build`) also runs them from the compiled `dist/`.

| File | Workflow | What the test proves |
|---|---|---|
| `mathWorkflow.ts` | Math | 3 × 4 = 12, clamped to 10 |
| `animatedValue.ts` | Animated value | Loop progress 0.25 at 0.5 s; eased output −0.875; top of the ping-pong = 1 |
| `logicWorkflow.ts` | Logic | Base colour by default; highlight when Space is held or scroll is ≥ 50 % |
| `mouseParallax.ts` | Vector (NODE_SYSTEM E1) | Right edge → 0.4. One half-life later → 0.2. Settles at 0, then stops re-evaluating downstream. |
| `randomOnClick.ts` | Random | Same seed → same sequence; resamples only on click; always within −15..15 |
| `proximityGlow.ts` | Interaction (E4) | Glow colour at the centre; base colour far away |
| `scrollTrigger.ts` | Trigger (E3) | Fires exactly once per upward crossing of 50 % |

## Math

```mermaid
flowchart LR
  w[Number 3] -->|value → a| m[Math multiply]
  h[Number 4] -->|value → b| m
  m -->|result → value| c[Clamp 0..10]
```

## Animated value

```mermaid
flowchart LR
  t[Time] -->|seconds → time| l[Loop 2 s pingpong]
  l -->|progress → t| e[Easing easeInOut]
  e -->|value → value| r[Map Range 0..1 → -1..1]
```

## Logic

```mermaid
flowchart LR
  s[Scroll Progress] -->|progress → a| c[Compare ≥ 0.5]
  k[Keyboard Space] -->|pressed → b| o[OR]
  c -->|result → a| o
  o -->|result → condition| w[Switch vec4]
  hi[Color #ff3366] -->|color → ifTrue| w
  lo[Color #223344] -->|color → ifFalse| w
```

## Vector: mouse parallax (E1)

```mermaid
flowchart LR
  m[Mouse Position] -->|position → vector| s[Split Vector 2]
  s -->|x → value| r[Map Range -1..1 → -0.4..0.4]
  r -->|result → target| sm[Smooth 0.2 s]
  sm -->|value → x| c[Combine Vector 3]
  c -.->|wave 4| out([3D Object Output rotation])
```

## Random

```mermaid
flowchart LR
  c[Mouse Click] -->|clicked → resample| r[Random -15..15 seed 7]
  r -->|value → target| s[Smooth 0.1 s]
```

## Interaction: proximity glow (E4)

```mermaid
flowchart LR
  m[Mouse Position] -->|position → a| d[Distance 2D to 0,0]
  d -->|distance → value| r[Map Range 0..0.6 → 1..0]
  r -->|result → target| s[Smooth 0.15 s]
  s -->|value → factor| b[Blend vec4]
  base[Color #202040] -->|color → a| b
  glow[Color #66ccff] -->|color → b| b
  b -.->|wave 4| out([Material Output color])
```

## Trigger: scroll trigger (E3)

```mermaid
flowchart LR
  s[Scroll Progress] -->|progress → a| c[Compare ≥ 0.5]
  c -->|result → condition| t[Trigger rising]
  t -->|fired → resample| r[Random seed 3]
  t -.->|Phase 12| play([animation play])
```

Dashed arrows are targets that don't exist yet (wave 4 outputs, Phase 12 animation play).
