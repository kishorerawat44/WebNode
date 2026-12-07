/**
 * The WebGL part of the 3D editor (React Three Fiber). Renders the shared
 * SceneGraph as a <primitive>, with orbit navigation, grid/axes, a
 * transform gizmo bound to the selected object, selection highlight and
 * click picking. While playing, clicks/hover feed the node runtime.
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { GizmoHelper, GizmoViewport, Grid, OrbitControls, OrthographicCamera, PerspectiveCamera, TransformControls } from '@react-three/drei';
import type { ComponentRef } from 'react';
import { useDocumentStore } from '../../core/store/documentStore';
import { useEditorStore } from '../../core/store/editorStore';
import { useSessionStore } from '../../core/store/sessionStore';
import { editorRuntime } from '../../runtime/editorRuntime';
import { editorSceneGraph } from '../../runtime/three/editorScene';
import type { SceneGraph } from '../../runtime/three/sceneGraph';
import { applySceneEnvironment, applyToneMapping, normalizeBloom } from '../../runtime/three/lighting';
import { GlowRenderer } from '../../runtime/three/glow';
import type { Bloom } from '../../core/document/types';
import { previewTransform } from './sceneActions';
import { useViewportView, type CameraPreset } from './viewportView';
import { setDropProbe } from './viewportDrop';

const PRESETS: Record<CameraPreset, [number, number, number]> = {
  perspective: [6, 4.5, 7],
  front: [0, 1, 10],
  back: [0, 1, -10],
  right: [10, 1, 0],
  left: [-10, 1, 0],
  top: [0, 12, 0.001],
};

const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const round = (n: number) => Math.round(n * 100) / 100;

/** Registers the drop probe (preset drops): ground point and object under a screen point. */
function DropProbe({ graph }: { graph: SceneGraph }) {
  const { camera, gl } = useThree();
  useEffect(() => {
    const raycaster = new THREE.Raycaster();
    const hit = new THREE.Vector3();
    setDropProbe((clientX, clientY) => {
      const r = gl.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const objectIds = [...new Set(raycaster.intersectObject(graph.root, true).map((i) => graph.pick(i.object)).filter((id): id is string => id !== null))];
      const ground = raycaster.ray.intersectPlane(GROUND, hit) ? { x: round(hit.x), y: 0, z: round(hit.z) } : null;
      return { ground, objectIds };
    });
    return () => setDropProbe(null);
  }, [camera, gl, graph]);
  return null;
}

/**
 * Glow (bloom) in the editor: takes over rendering at priority 1 (R3F then
 * skips its own render); the axis gizmo draws on top at priority 2.
 */
function Glow({ bloom }: { bloom: Bloom }) {
  const { gl, scene, camera } = useThree();
  const glow = useMemo(() => new GlowRenderer(gl, scene, camera), [gl, scene, camera]);
  useEffect(() => () => glow.dispose(), [glow]);
  useEffect(() => glow.setBloom(bloom), [glow, bloom]);
  useFrame((state, delta) => {
    glow.setSize(state.size.width, state.size.height, state.viewport.dpr);
    glow.render(state.scene, state.camera, delta);
  }, 1);
  return null;
}

function SceneContent({ graph }: { graph: SceneGraph }) {
  const scene = useDocumentStore((s) => s.document?.scene);
  const selection = useSessionStore((s) => s.selection);
  const selected = useSessionStore((s) => s.selected);
  const tool = useEditorStore((s) => s.tool);
  const projection = useEditorStore((s) => s.projection);
  const showGrid = useEditorStore((s) => s.showGrid);
  const showAxes = useEditorStore((s) => s.showAxes);
  const snap = useEditorStore((s) => s.snap);
  const playing = useEditorStore((s) => s.playing);
  const preset = useViewportView((s) => s.preset);
  const presetNonce = useViewportView((s) => s.presetNonce);
  const focusNonce = useViewportView((s) => s.focusNonce);
  const throughCamera = useViewportView((s) => s.throughCamera);
  const orbit = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera, gl } = useThree();
  const helpers = useRef(new Map<string, THREE.BoxHelper>());
  const dragging = useRef(false);

  const selectedIds = useMemo(() => (selection?.kind === 'object' ? selected : []), [selection, selected]);
  const primary = selection?.kind === 'object' ? selection.id : null;
  const primaryObj = primary ? graph.get(primary) : undefined;
  const primarySrc = scene?.objects.find((o) => o.id === primary);
  const gizmoOn = !!primaryObj && !!primarySrc && !primarySrc.locked && !playing && !throughCamera && tool !== 'select';

  // Environment: background, fog (incl. height fog), exposure, glow.
  const env = scene?.environment;
  const bloom = useMemo(() => normalizeBloom(env?.bloom), [env?.bloom]);
  useEffect(() => {
    const three = graph.root.parent as THREE.Scene | null;
    if (!three || !env) return;
    applySceneEnvironment(three, env, graph.heightFog);
    applyToneMapping(gl, env);
  }, [env, gl, graph]);

  // Camera presets.
  useEffect(() => {
    const [x, y, z] = PRESETS[preset];
    camera.position.set(x, y, z);
    orbit.current?.target.set(0, preset === 'top' ? 0 : 0.5, 0);
    orbit.current?.update();
  }, [preset, presetNonce, camera]); // presetNonce re-applies the same preset

  // Focus selection.
  useEffect(() => {
    if (!focusNonce || !primaryObj || !orbit.current) return;
    const box = new THREE.Box3().setFromObject(primaryObj);
    const center = box.isEmpty() ? primaryObj.getWorldPosition(new THREE.Vector3()) : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? 1 : box.getSize(new THREE.Vector3()).length();
    const dir = camera.position.clone().sub(orbit.current.target).normalize();
    orbit.current.target.copy(center);
    camera.position.copy(center).addScaledVector(dir, Math.max(2, size * 1.8));
    orbit.current.update();
  }, [focusNonce]); // run on request only

  // Selection highlight (box helpers).
  useEffect(() => {
    const map = helpers.current;
    for (const [id, helper] of map) {
      if (!selectedIds.includes(id)) {
        helper.removeFromParent();
        helper.dispose();
        map.delete(id);
      }
    }
    const three = graph.root.parent;
    for (const id of selectedIds) {
      const obj = graph.get(id);
      if (!obj || map.has(id) || !three) continue;
      const helper = new THREE.BoxHelper(obj, id === primary ? 0x22d3ee : 0x0ea5b7);
      helper.userData.helper = true;
      three.add(helper);
      map.set(id, helper);
    }
  }, [selectedIds, primary, graph, scene]);
  useEffect(() => {
    const map = helpers.current;
    return () => {
      for (const h of map.values()) {
        h.removeFromParent();
        h.dispose();
      }
      map.clear();
    };
  }, []);

  useFrame((state, delta) => {
    graph.applyOverrides(editorRuntime.overrides);
    graph.update(playing ? delta : 0);
    for (const h of helpers.current.values()) h.update();
    // Look through the scene's active camera.
    const active = throughCamera && scene ? graph.activeCamera(scene) : null;
    if (active) {
      active.updateWorldMatrix(true, false);
      active.matrixWorld.decompose(state.camera.position, state.camera.quaternion, new THREE.Vector3());
      if (active instanceof THREE.PerspectiveCamera && state.camera instanceof THREE.PerspectiveCamera) {
        state.camera.fov = active.fov;
        state.camera.near = active.near;
        state.camera.far = active.far;
        state.camera.zoom = active.zoom;
        state.camera.updateProjectionMatrix();
      }
    }
  });

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (dragging.current) return;
    const id = graph.pick(e.object);
    if (!id) return;
    e.stopPropagation();
    if (playing) {
      editorRuntime.clickObject(id);
      return;
    }
    const session = useSessionStore.getState();
    if (e.shiftKey || e.ctrlKey || e.metaKey) session.toggleSelect({ kind: 'object', id });
    else session.select({ kind: 'object', id });
  };

  return (
    <>
      {projection === 'orthographic' ? (
        <OrthographicCamera makeDefault position={PRESETS[preset]} zoom={70} near={-100} far={1000} />
      ) : (
        <PerspectiveCamera makeDefault position={PRESETS[preset]} fov={50} near={0.05} far={500} />
      )}
      <OrbitControls ref={orbit} makeDefault enabled={!throughCamera} enableZoom={!playing} enableDamping={false} />
      <primitive
        object={graph.root}
        onClick={onClick}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          if (playing) editorRuntime.hovered = graph.pick(e.object);
        }}
        onPointerOut={() => {
          if (playing) editorRuntime.hovered = null;
        }}
        onPointerDown={(e: ThreeEvent<PointerEvent>) => {
          if (playing) editorRuntime.pressed = graph.pick(e.object);
        }}
        onPointerUp={() => {
          editorRuntime.pressed = null;
        }}
      />
      {/* Editor fill light so an unlit scene is still visible (never exported). */}
      {scene && !scene.objects.some((o) => o.kind === 'light') && <hemisphereLight args={['#ffffff', '#334', 1.2]} />}
      {showGrid && (
        <Grid
          infiniteGrid
          cellSize={0.5}
          sectionSize={2.5}
          cellColor="#2a2e3a"
          sectionColor="#3a4152"
          fadeDistance={60}
          position={[0, -0.001, 0]}
        />
      )}
      {showAxes && <axesHelper args={[1.5]} />}
      {gizmoOn && primaryObj && (
        <TransformControls
          object={primaryObj}
          mode={tool as 'translate' | 'rotate' | 'scale'}
          translationSnap={snap ? 0.25 : null}
          rotationSnap={snap ? Math.PI / 12 : null}
          scaleSnap={snap ? 0.1 : null}
          onMouseDown={() => {
            dragging.current = true;
            useDocumentStore.getState().beginEdit(`${tool === 'translate' ? 'Move' : tool === 'rotate' ? 'Rotate' : 'Scale'} object`);
          }}
          onMouseUp={() => {
            useDocumentStore.getState().commitEdit();
            setTimeout(() => (dragging.current = false), 0);
          }}
          onObjectChange={() => {
            if (!primary) return;
            const o = primaryObj;
            previewTransform(primary, {
              position: { x: o.position.x, y: o.position.y, z: o.position.z },
              rotation: { x: o.rotation.x, y: o.rotation.y, z: o.rotation.z },
              scale: { x: o.scale.x, y: o.scale.y, z: o.scale.z },
            });
          }}
        />
      )}
      {bloom && <Glow bloom={bloom} />}
      <GizmoHelper alignment="bottom-right" margin={[64, 64]} renderPriority={bloom ? 2 : 1}>
        <GizmoViewport labelColor="#0d0e12" axisHeadScale={0.9} />
      </GizmoHelper>
    </>
  );
}

export default function ViewportCanvas() {
  const projectId = useDocumentStore((s) => s.document?.meta.id);
  const graph = useMemo(() => (projectId === undefined ? editorSceneGraph() : editorSceneGraph()), [projectId]);
  return (
    <Canvas
      key={projectId}
      shadows
      dpr={[1, 2]}
      gl={{ antialias: true, preserveDrawingBuffer: false }}
      onPointerMissed={(e) => {
        if (e.button !== 0 || useEditorStore.getState().playing) return;
        if (useSessionStore.getState().selection?.kind === 'object') useSessionStore.getState().select(null);
      }}
      onPointerMove={(e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        editorRuntime.pointer = { x: e.clientX - r.left, y: e.clientY - r.top, inside: true };
        editorRuntime.surface = { width: r.width, height: r.height };
      }}
      onPointerLeave={() => {
        editorRuntime.pointer = { ...editorRuntime.pointer, inside: false };
      }}
      data-testid="viewport-canvas"
    >
      <SceneContent graph={graph} />
      <DropProbe graph={graph} />
    </Canvas>
  );
}
