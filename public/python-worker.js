// Python in the browser (Pyodide: CPython compiled to WebAssembly, with pandas and numpy available).
// One worker is one Python session, like one Jupyter kernel; "Stop" terminates and restarts it.
// Pyodide 314 runs only in module workers (classic workers are refused).
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs';

const HELPER = `
import linecache, sys, traceback
from pyodide.code import eval_code_async

async def __lms_run(source, namespace, show_html):
    linecache.cache['<cell>'] = (len(source), None, source.splitlines(True), '<cell>')  # tracebacks show your lines
    try:
        result = await eval_code_async(source, namespace, filename='<cell>')
    except BaseException as error:
        frames = error.__traceback__
        while frames is not None and frames.tb_frame.f_code.co_filename != '<cell>':
            frames = frames.tb_next
        sys.stderr.write(''.join(traceback.format_exception(type(error), error, frames)))
        return 'error'
    if result is not None:
        try:
            pandas = type(result).__module__.split('.')[0] == 'pandas'  # 'pandas' in pandas 3, 'pandas.core.frame' before
            if pandas and hasattr(result, 'to_html'):  # DataFrame: a table, as Jupyter shows it (cells escaped)
                show_html(result.to_html(max_rows=60, max_cols=30))
            elif pandas and hasattr(result, 'to_frame'):  # Series
                show_html(result.to_frame().to_html(max_rows=60))
            else:
                sys.stdout.write(repr(result) + '\\n')
        except Exception as error:
            sys.stderr.write(f'Could not display the result: {error!r}\\n')
    return 'ok'
`;

// PySpark code in the browser: SQLFrame runs the PySpark DataFrame API on DuckDB, and activate()
// makes "from pyspark.sql import …" use it. It is not Spark: no JVM, plans, partitions or Spark UI.
const SQLFRAME = 'sqlframe==3.46.2';
const SPARK_SHIM = `
import duckdb
from importlib.metadata import version as _version
from sqlframe import activate
activate("duckdb")
from sqlframe.duckdb import DuckDBSession
if not hasattr(DuckDBSession, "version"):
    DuckDBSession.version = f"SQLFrame {_version('sqlframe')} on DuckDB {duckdb.__version__} (the PySpark API, not Spark)"
`;
let sparkReady = null;

let python = null;
let namespace = null;
let current = null;
let pending = new Uint8Array(0); // the rest of the stdin line Python has not read yet
const encoder = new TextEncoder();
const status = text => postMessage({ status: text });
const emit = (stream, text) => current && postMessage({ id: current.id, event: { stream, text } });

const ready = (async () => {
  status('Starting Python in your browser (first time: about 12 MB)…');
  python = await loadPyodide();
  const writer = stream => {
    const decoder = new TextDecoder(); // stream: true keeps a character split across two writes intact
    return { write: bytes => { emit(stream, decoder.decode(bytes, { stream: true })); return bytes.length; } };
  };
  python.setStdout(writer('stdout'));
  python.setStderr(writer('stderr'));
  // Byte-level reads: a line of any length (a 10 KB JSON input) arrives whole, over as many reads as it needs.
  python.setStdin({
    read: buffer => {
      if (!pending.length) {
        if (!current || !current.stdin.length) return 0; // end of input: input() raises EOFError, as with an empty terminal
        const line = current.stdin.shift() + '\n';
        emit('stdin', line);
        pending = encoder.encode(line);
      }
      const n = Math.min(buffer.length, pending.length);
      buffer.set(pending.subarray(0, n));
      pending = pending.subarray(n);
      return n;
    },
  });
  await python.runPythonAsync(HELPER);
  namespace = python.globals.get('dict')();
  status('');
})();

const OPS = {
  async run({ id, code, stdin = '' }) {
    current = { id, stdin: stdin === '' ? [] : stdin.replace(/\n$/, '').split('\n') };
    pending = new Uint8Array(0);
    try {
      await python.loadPackagesFromImports(code, { messageCallback: message => /^Loading /.test(message) && status(message), errorCallback: () => {} });
      status('');
      const outcome = await python.globals.get('__lms_run')(code, namespace, html => emit('html', html));
      return { ok: outcome === 'ok' };
    } finally {
      current = null;
    }
  },
  async files({ files }) {
    for (const file of files) {
      status(`Downloading ${file.name}…`);
      const response = await fetch(file.url);
      if (!response.ok) throw new Error(`Could not download ${file.name} (HTTP ${response.status}).`);
      python.FS.writeFile(file.name, new Uint8Array(await response.arrayBuffer()));
    }
    status('');
    return { cwd: python.FS.cwd() };
  },
  async spark() {
    sparkReady ||= (async () => {
      status('Loading the PySpark API (SQLFrame on DuckDB; first time about 20 MB)…');
      await python.loadPackage(['micropip', 'duckdb', 'pytz'], { messageCallback: () => {}, errorCallback: () => {} });
      await python.pyimport('micropip').install(SQLFRAME);
      await python.runPythonAsync(SPARK_SHIM);
      status('');
    })().catch(error => { sparkReady = null; throw error; });
    await sparkReady;
    return {};
  },
  async reset() {
    namespace.destroy();
    namespace = python.globals.get('dict')();
    return {};
  },
};

self.onmessage = async ({ data }) => {
  try {
    await ready;
    postMessage({ id: data.id, result: await OPS[data.op](data) });
  } catch (error) {
    status('');
    postMessage({ id: data.id, error: { message: error.message || String(error) } });
  }
};
