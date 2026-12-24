const baseUrl = process.env.LOAD_TEST_URL || 'http://127.0.0.1:5000/api/health/live';
const totalRequests = Number.parseInt(process.env.LOAD_TEST_REQUESTS || '500', 10);
const concurrency = Number.parseInt(process.env.LOAD_TEST_CONCURRENCY || '25', 10);
const timeoutMs = Number.parseInt(process.env.LOAD_TEST_TIMEOUT_MS || '5000', 10);

if (!Number.isInteger(totalRequests) || totalRequests < 1 || totalRequests > 100_000)
  throw new Error('LOAD_TEST_REQUESTS must be between 1 and 100000');
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 250)
  throw new Error('LOAD_TEST_CONCURRENCY must be between 1 and 250');
if (!Number.isInteger(timeoutMs) || timeoutMs < 250 || timeoutMs > 60_000)
  throw new Error('LOAD_TEST_TIMEOUT_MS must be between 250 and 60000');
const target = new URL(baseUrl);
if (!['http:', 'https:'].includes(target.protocol))
  throw new Error('LOAD_TEST_URL must use HTTP or HTTPS');

const durations = [];
const statuses = new Map();
let nextRequest = 0;
let completed = 0;
let failures = 0;
const started = performance.now();

async function worker() {
  while (true) {
    if (nextRequest >= totalRequests) return;
    // Reserve one request synchronously before awaiting network I/O.
    nextRequest += 1;
    const requestStarted = performance.now();
    try {
      const response = await fetch(target, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'user-agent': 'PulseWatch-load-test/1.0' }
      });
      completed += 1;
      durations.push(performance.now() - requestStarted);
      statuses.set(response.status, (statuses.get(response.status) || 0) + 1);
      await response.body?.cancel();
    } catch {
      failures += 1;
    }
  }
}

await Promise.all(Array.from({ length: Math.min(concurrency, totalRequests) }, () => worker()));
const elapsedSeconds = (performance.now() - started) / 1000;
const sorted = [...durations].sort((a, b) => a - b);
const percentile = (p) =>
  sorted.length
    ? Number(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)].toFixed(2))
    : null;
const statusCounts = Object.fromEntries([...statuses.entries()].sort(([a], [b]) => a - b));
console.log(
  JSON.stringify(
    {
      target: `${target.origin}${target.pathname}`,
      requested: totalRequests,
      completed,
      failures,
      elapsedSeconds: Number(elapsedSeconds.toFixed(2)),
      requestsPerSecond: Number((totalRequests / elapsedSeconds).toFixed(2)),
      latencyMs: {
        p50: percentile(0.5),
        p95: percentile(0.95),
        p99: percentile(0.99),
        max: sorted.length ? Number(sorted.at(-1).toFixed(2)) : null
      },
      statusCodes: statusCounts
    },
    null,
    2
  )
);
if (failures > 0 || [...statuses.keys()].some((status) => status >= 400)) process.exitCode = 1;
