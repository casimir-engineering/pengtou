import { useEffect, useState } from 'preact/hooks';

type EditorModule = typeof import('../editor/SubjectEditor');
let loaded: EditorModule | null = null;
let loading: Promise<EditorModule> | null = null;

export function preloadEditor() {
  if (!loading) loading = import('../editor/SubjectEditor').then((m) => (loaded = m));
  return loading;
}

/** The editor module, loaded on first use (it is the heavy part of the app). */
export function useEditorModule(want: boolean): EditorModule | null {
  const [mod, setMod] = useState<EditorModule | null>(loaded);
  useEffect(() => {
    if (want && !mod) preloadEditor().then(setMod);
  }, [want]);
  return mod;
}
