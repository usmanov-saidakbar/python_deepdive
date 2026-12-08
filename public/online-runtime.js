// Run exercises in the browser: PostgreSQL (sql-worker.js), Python (python-worker.js),
// and Google Colab for PySpark, which needs a JVM. Shared by every page that links to practice.
(function (root) {
  const REPO = 'usmanov-saidakbar/python_deepdive';
  const SQL_AREAS = new Set(['SQL', 'Data modeling', 'Data quality', 'BI / DAX']);
  const PYTHON_AREAS = new Set(['Python', 'Advanced Python']);
  const SPARK_AREAS = new Set(['PySpark', 'Streaming']);

  // A worker that answers {id, op, ...} requests; stop() terminates it and the next call starts a fresh one.
  function client(url, options = {}) {
    let worker = null;
    let next = 0;
    const pending = new Map();
    const listeners = new Set();
    const failAll = error => { for (const p of pending.values()) p.reject(error); pending.clear(); };
    function start() {
      worker = new Worker(url, options);
      worker.onmessage = ({ data }) => {
        if ('status' in data) { listeners.forEach(fn => fn(data.status)); return; }
        const p = pending.get(data.id);
        if (!p) return;
        if (data.event) { p.onEvent && p.onEvent(data.event); return; }
        pending.delete(data.id);
        if (data.error) p.reject(Object.assign(new Error(data.error.message), data.error));
        else p.resolve(data.result);
      };
      worker.onerror = event => {
        event.preventDefault();
        listeners.forEach(fn => fn(''));
        failAll(new Error('The online runtime could not start. Check your internet connection (it loads from cdn.jsdelivr.net) and reload the page.'));
        worker.terminate();
        worker = null;
      };
    }
    return {
      call(op, args = {}, onEvent) {
        if (!worker) start();
        const id = ++next;
        return new Promise((resolve, reject) => {
          pending.set(id, { resolve, reject, onEvent });
          worker.postMessage({ ...args, id, op });
        });
      },
      stop() {
        if (worker) worker.terminate();
        worker = null;
        listeners.forEach(fn => fn(''));
        failAll(Object.assign(new Error('Stopped. The session was restarted, so earlier variables and tables are gone.'), { stopped: true }));
      },
      onStatus(fn) { listeners.add(fn); },
      get busy() { return pending.size > 0; },
    };
  }

  const sql = () => client('/sql-worker.js', { type: 'module' });
  const python = () => client('/python-worker.js', { type: 'module' });

  function colabUrl(path) {
    return `https://colab.research.google.com/github/${REPO}/blob/main/public${path}`;
  }
  const isSparkNotebook = url => /^\/spark-lab\/notebooks\/[\w.-]+\.ipynb$/.test(url || '');
  const isNotebook = url => /^\/(interview-assets|spark-lab)\/[\w./-]+\.ipynb$/.test(url || '');

  // Where a downloadable resource opens online, or null when it is already a web page.
  function resourceUrl(url) {
    if (isSparkNotebook(url)) return colabUrl(url);
    if (isNotebook(url)) return '/workspace.html?notebook=' + encodeURIComponent(url);
    return null;
  }

  // The online place to solve a practice item, or null when the item is a web page already (LeetCode, …)
  // or cannot run in a browser (orchestration, operations and design labs are written answers).
  function practice(problem, area) {
    if (!problem) return null;
    if (/^real:/.test(problem.id)) return { url: '/workspace.html?q=' + encodeURIComponent(problem.id), label: 'Solve online' };
    if (!/^lab:/.test(problem.id)) return null;
    if (SPARK_AREAS.has(area)) return { url: colabUrl('/spark-lab/notebooks/pyspark_sandbox.ipynb'), label: 'Open PySpark in Colab ↗', external: true };
    if (SQL_AREAS.has(area) || PYTHON_AREAS.has(area)) return { url: '/workspace.html?q=' + encodeURIComponent(problem.id), label: 'Solve online' };
    return null;
  }

  // The online workspace for a whole set of real assessment questions.
  function setUrl(set) {
    if (!set || !set.questions || !set.questions.length) return null;
    if (set.track === 'py') {
      const notebook = (set.downloads || []).find(d => isNotebook(d.url));
      return notebook ? resourceUrl(notebook.url) : '/workspace.html?python';
    }
    if (set.track === 'sql' && set.id !== 'northbank-stage1') return '/workspace.html?sql=telegram';
    return '/workspace.html?q=' + encodeURIComponent(`real:${set.id}:${set.questions[0].id}`);
  }

  root.OnlineRuntime = { sql, python, colabUrl, resourceUrl, practice, setUrl, isNotebook, isSparkNotebook, SQL_AREAS, PYTHON_AREAS, SPARK_AREAS };
})(typeof self !== 'undefined' ? self : this);
