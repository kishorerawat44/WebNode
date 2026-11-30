/** Lazily loads the bundled exported-site runtime (see build-tools/runtimeBundle.ts). */
export async function loadRuntimeBundle(): Promise<string> {
  const mod = await import('virtual:nodeweb-runtime');
  return mod.default;
}
