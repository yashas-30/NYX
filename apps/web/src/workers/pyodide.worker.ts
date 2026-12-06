// Pyodide WebAssembly execution worker with /workspace Virtual Filesystem and REPL persistence
const ctx: Worker = self as any;

let pyodideInstance: any = null;
let initPromise: Promise<void> | null = null;

async function getPyodide() {
  if (!initPromise) {
    initPromise = (async () => {
      // @ts-ignore
      importScripts('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js');
      // @ts-ignore
      pyodideInstance = await loadPyodide({
        indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/',
      });
      try {
        await pyodideInstance.loadPackage(['numpy', 'matplotlib', 'pandas']);
      } catch (pkgErr) {
        console.warn('[PyodideWorker] Optional packages failed to load:', pkgErr);
      }

      // Ensure /workspace directory exists in Emscripten Virtual FS
      try {
        pyodideInstance.FS.stat('/workspace');
      } catch {
        try {
          pyodideInstance.FS.mkdir('/workspace');
        } catch (mkErr) {
          console.warn('[PyodideWorker] Failed to create /workspace dir:', mkErr);
        }
      }

      // Initialize persistent REPL global namespace
      pyodideInstance.runPython(`
import sys, os
if '/workspace' not in sys.path:
    sys.path.insert(0, '/workspace')

_nyx_globals = {
    '__name__': '__main__',
    '__builtins__': __builtins__,
}
`);
    })();
  }
  await initPromise;
  return pyodideInstance;
}

ctx.onmessage = async (event: MessageEvent<any>) => {
  const data = event.data;
  const action = data.action || 'run_code';
  const id = data.id;

  try {
    const py = await getPyodide();

    if (action === 'mount_file') {
      const { filename, content, isBase64 } = data;
      let rawBytes: Uint8Array;

      if (isBase64 && typeof content === 'string') {
        const binStr = atob(content);
        rawBytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) {
          rawBytes[i] = binStr.charCodeAt(i);
        }
      } else if (typeof content === 'string') {
        rawBytes = new TextEncoder().encode(content);
      } else {
        rawBytes = new Uint8Array(content);
      }

      const filePath = `/workspace/${filename}`;
      py.FS.writeFile(filePath, rawBytes);
      ctx.postMessage({ id, success: true, path: filePath, action: 'mount_file' });
      return;
    }

    if (action === 'reset_kernel') {
      py.runPython(`
_nyx_globals.clear()
_nyx_globals['__name__'] = '__main__'
_nyx_globals['__builtins__'] = __builtins__
`);
      ctx.postMessage({ id, success: true, action: 'reset_kernel' });
      return;
    }

    // Default: 'run_code'
    const code = data.code || '';

    // Snapshot existing files in /workspace before execution
    let initialFiles = new Set<string>();
    try {
      const entries = py.FS.readdir('/workspace').filter((f: string) => f !== '.' && f !== '..');
      initialFiles = new Set(entries);
    } catch {
      // workspace read fallback
    }

    // Redirect stdout and stderr into in-memory string buffers
    py.runPython(`
import sys, io
sys.stdout = io.StringIO()
sys.stderr = io.StringIO()
`);

    // Store user code in a temporary variable and execute within _nyx_globals
    py.globals.set('_nyx_temp_code', code);
    py.runPython(`
exec(compile(_nyx_temp_code, '<nyx-cell>', 'exec'), _nyx_globals)
`);

    const stdout: string = py.runPython('sys.stdout.getvalue()');
    const stderr: string = py.runPython('sys.stderr.getvalue()');

    // Extract any rendered matplotlib figures
    const hasPlot: boolean = py.runPython(`
try:
    import matplotlib.pyplot as plt
    has_figs = len(plt.get_fignums()) > 0
except Exception:
    has_figs = False
has_figs
`);

    let figureBase64: string | null = null;
    if (hasPlot) {
      figureBase64 = py.runPython(`
import io as _io, base64
buf = _io.BytesIO()
plt.savefig(buf, format='png', bbox_inches='tight')
buf.seek(0)
img_str = base64.b64encode(buf.read()).decode('utf-8')
plt.close('all')
img_str
`);
    }

    // Detect newly created output files in /workspace (e.g. df.to_csv('/workspace/out.csv'))
    const outputFiles: Array<{ name: string; base64: string; size: number }> = [];
    try {
      const currentFiles = py.FS.readdir('/workspace').filter(
        (f: string) => f !== '.' && f !== '..'
      );
      for (const f of currentFiles) {
        if (!initialFiles.has(f)) {
          const fileData = py.FS.readFile(`/workspace/${f}`);
          let bin = '';
          const bytes = new Uint8Array(fileData);
          for (let i = 0; i < bytes.byteLength; i++) {
            bin += String.fromCharCode(bytes[i]);
          }
          outputFiles.push({
            name: f,
            base64: btoa(bin),
            size: bytes.byteLength,
          });
        }
      }
    } catch {
      // Output files detection fallback
    }

    // Inspect _nyx_globals for any active pandas DataFrame or 2D numpy array to render an interactive table
    let dataframe: {
      name: string;
      columns: string[];
      rows: (string | null)[][];
      totalRows: number;
      totalCols: number;
    } | null = null;

    try {
      const rawDfJson: string | null = py.runPython(`
def _nyx_inspect_dataframe():
    import json
    for k, v in reversed(list(_nyx_globals.items())):
        if k.startswith('_'):
            continue
        t_str = str(type(v))
        if 'pandas.core.frame.DataFrame' in t_str:
            cols = [str(c) for c in v.columns]
            nrows, ncols = v.shape
            head = v.head(30)
            rows = []
            for _, r in head.iterrows():
                rows.append([None if (r[c] is None or (hasattr(r[c], "isna") and r[c].isna())) else str(r[c]) for c in v.columns])
            return json.dumps({
                "name": k,
                "columns": cols,
                "rows": rows,
                "totalRows": nrows,
                "totalCols": ncols
            })
        elif 'numpy.ndarray' in t_str and v.ndim == 2:
            nrows, ncols = v.shape
            cols = [f"Col {j}" for j in range(ncols)]
            rows = [[str(cell) for cell in row] for row in v[:30]]
            return json.dumps({
                "name": k,
                "columns": cols,
                "rows": rows,
                "totalRows": nrows,
                "totalCols": ncols
            })
    return None
_nyx_inspect_dataframe()
`);
      if (rawDfJson) {
        dataframe = JSON.parse(rawDfJson);
      }
    } catch {
      // Dataframe extraction fallback
    }

    ctx.postMessage({
      id,
      stdout,
      stderr,
      figureBase64,
      outputFiles,
      dataframe,
      error: null,
      action: 'run_code',
    });
  } catch (err: any) {
    ctx.postMessage({
      id,
      stdout: '',
      stderr: '',
      figureBase64: null,
      outputFiles: [],
      error: err?.message || String(err),
      action: 'run_code',
    });
  }
};
