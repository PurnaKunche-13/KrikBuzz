// All rates are per ingestion process and must fit its allocated provider quota.
export function pollPolicy(hourlyBudget: number, configuredMs: number) {
  const reserved = Math.max(1, Math.floor(hourlyBudget * 0.85));
  const base = Math.max(250, Math.ceil(3600000 / reserved), configuredMs);
  // Fallback discovery can scan at most four pages. Refresh already-known active
  // fixtures individually between discoveries, reserving capacity for the scan.
  const discoveryMs = Math.max(
    60000,
    Math.ceil((4 * 3600000) / Math.max(1, Math.floor(reserved * 0.2))),
  );
  const discoveryCalls = 4 * Math.ceil(3600000 / discoveryMs);
  const probeReserve = Math.min(24, Math.floor(reserved * 0.05));
  const targetCalls = Math.max(1, reserved - discoveryCalls - probeReserve);
  const targetMs = Math.max(base, Math.ceil(3600000 / targetCalls));
  const idleMs = Math.max(base, 10000);
  const fallbackIdleMs = Math.max(idleMs, Math.ceil((4 * 3600000) / reserved));
  const primaryUsage = Math.min(hourlyBudget, Math.ceil(3600000 / base));
  const fallbackUsage = Math.min(
    hourlyBudget,
    Math.max(
      Math.ceil(3600000 / targetMs) + discoveryCalls + probeReserve,
      4 * Math.ceil(3600000 / fallbackIdleMs),
    ),
  );
  return {
    base,
    idleMs,
    discoveryMs,
    targetMs,
    fallbackIdleMs,
    primaryUsage,
    fallbackUsage,
  };
}
