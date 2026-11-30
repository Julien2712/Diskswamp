/**
 * Number of scan workers.
 *
 * Workers use blocking syscalls. On Windows each file stat opens a handle (and goes through
 * antivirus filters), so workers spend most of their time waiting on I/O rather than computing:
 * running more workers than cores hides that latency. On macOS/Linux stats are cheap and CPU-bound,
 * so we keep one core for the UI.
 *
 * `DISKSWEEP_WORKERS` (1-64) overrides the choice, to experiment on a given machine.
 */
export function chooseConcurrency(
  cpuCount: number,
  platform: string,
  env: Record<string, string | undefined> = {}
): number {
  const override = Number.parseInt(env['DISKSWEEP_WORKERS'] ?? '', 10)
  if (Number.isFinite(override) && override >= 1) return Math.min(64, override)
  const cpus = Math.max(1, cpuCount)
  if (platform === 'win32') return Math.min(16, Math.max(6, cpus * 2))
  return Math.min(8, Math.max(2, cpus - 1))
}
