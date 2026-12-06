(function(){let e=self,t=null,n=null;async function r(){return n||=(async()=>{importScripts(`https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js`),t=await loadPyodide({indexURL:`https://cdn.jsdelivr.net/pyodide/v0.26.4/full/`});try{await t.loadPackage([`numpy`,`matplotlib`,`pandas`])}catch(e){console.warn(`[PyodideWorker] Optional packages failed to load:`,e)}try{t.FS.stat(`/workspace`)}catch{try{t.FS.mkdir(`/workspace`)}catch(e){console.warn(`[PyodideWorker] Failed to create /workspace dir:`,e)}}t.runPython(`
import sys, os
if '/workspace' not in sys.path:
    sys.path.insert(0, '/workspace')

_nyx_globals = {
    '__name__': '__main__',
    '__builtins__': __builtins__,
}
`)})(),await n,t}e.onmessage=async t=>{let n=t.data,i=n.action||`run_code`,a=n.id;try{let t=await r();if(i===`mount_file`){let{filename:r,content:i,isBase64:o}=n,s;if(o&&typeof i==`string`){let e=atob(i);s=new Uint8Array(e.length);for(let t=0;t<e.length;t++)s[t]=e.charCodeAt(t)}else s=typeof i==`string`?new TextEncoder().encode(i):new Uint8Array(i);let c=`/workspace/${r}`;t.FS.writeFile(c,s),e.postMessage({id:a,success:!0,path:c,action:`mount_file`});return}if(i===`reset_kernel`){t.runPython(`
_nyx_globals.clear()
_nyx_globals['__name__'] = '__main__'
_nyx_globals['__builtins__'] = __builtins__
`),e.postMessage({id:a,success:!0,action:`reset_kernel`});return}let o=n.code||``,s=new Set;try{let e=t.FS.readdir(`/workspace`).filter(e=>e!==`.`&&e!==`..`);s=new Set(e)}catch{}t.runPython(`
import sys, io
sys.stdout = io.StringIO()
sys.stderr = io.StringIO()
`),t.globals.set(`_nyx_temp_code`,o),t.runPython(`
exec(compile(_nyx_temp_code, '<nyx-cell>', 'exec'), _nyx_globals)
`);let c=t.runPython(`sys.stdout.getvalue()`),l=t.runPython(`sys.stderr.getvalue()`),u=t.runPython(`
try:
    import matplotlib.pyplot as plt
    has_figs = len(plt.get_fignums()) > 0
except Exception:
    has_figs = False
has_figs
`),d=null;u&&(d=t.runPython(`
import io as _io, base64
buf = _io.BytesIO()
plt.savefig(buf, format='png', bbox_inches='tight')
buf.seek(0)
img_str = base64.b64encode(buf.read()).decode('utf-8')
plt.close('all')
img_str
`));let f=[];try{let e=t.FS.readdir(`/workspace`).filter(e=>e!==`.`&&e!==`..`);for(let n of e)if(!s.has(n)){let e=t.FS.readFile(`/workspace/${n}`),r=``,i=new Uint8Array(e);for(let e=0;e<i.byteLength;e++)r+=String.fromCharCode(i[e]);f.push({name:n,base64:btoa(r),size:i.byteLength})}}catch{}let p=null;try{let e=t.runPython(`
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
`);e&&(p=JSON.parse(e))}catch{}e.postMessage({id:a,stdout:c,stderr:l,figureBase64:d,outputFiles:f,dataframe:p,error:null,action:`run_code`})}catch(t){e.postMessage({id:a,stdout:``,stderr:``,figureBase64:null,outputFiles:[],error:t?.message||String(t),action:`run_code`})}}})();