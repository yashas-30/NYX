export interface PyOutputFile {
  name: string;
  base64: string;
  size: number;
}

export interface PyDataframeOutput {
  name: string;
  columns: string[];
  rows: (string | null)[][];
  totalRows: number;
  totalCols: number;
}

export interface PyExecutionResult {
  stdout: string;
  stderr: string;
  figureBase64: string | null;
  outputFiles?: PyOutputFile[];
  dataframe?: PyDataframeOutput | null;
  error: string | null;
}

let pyWorker: Worker | null = null;
const pendingRequests = new Map<string, (res: any) => void>();

function getWorker(): Worker {
  if (!pyWorker) {
    pyWorker = new Worker(new URL('./pyodide.worker.ts', import.meta.url), { type: 'module' });
    pyWorker.onmessage = (event: MessageEvent<any>) => {
      const { id, ...result } = event.data;
      const resolver = pendingRequests.get(id);
      if (resolver) {
        resolver(result);
        pendingRequests.delete(id);
      }
    };
    pyWorker.onerror = (err) => {
      console.error('[PyodideWorker] Uncaught error in worker:', err);
    };
  }
  return pyWorker;
}

export async function executePythonCode(code: string): Promise<PyExecutionResult> {
  const id = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  const worker = getWorker();
  return new Promise((resolve) => {
    pendingRequests.set(id, resolve);
    worker.postMessage({ id, code, action: 'run_code' });
  });
}

export async function mountFileToWorkspace(
  filename: string,
  content: string | Uint8Array,
  isBase64 = false
): Promise<{ success: boolean; path: string }> {
  const id = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  const worker = getWorker();
  return new Promise((resolve) => {
    pendingRequests.set(id, resolve);
    worker.postMessage({ id, action: 'mount_file', filename, content, isBase64 });
  });
}

export async function resetPythonKernel(): Promise<{ success: boolean }> {
  const id = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  const worker = getWorker();
  return new Promise((resolve) => {
    pendingRequests.set(id, resolve);
    worker.postMessage({ id, action: 'reset_kernel' });
  });
}
