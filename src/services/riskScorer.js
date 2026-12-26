const { isSpecified } = require('./verifier');

const CRITICAL_EXTRACTION_FIELDS = [
  { key: 'projectType', label: 'Project type' },
  { key: 'features', label: 'Required features' },
  { key: 'deliverables', label: 'Deliverables' },
  { key: 'deadline', label: 'Deadline' },
  { key: 'budget', label: 'Budget' },
  { key: 'content', label: 'Content ownership' }
];

function computeScopeRisk(data = {}) {
  const contradictions = Array.isArray(data.contradictions) ? data.contradictions : [];
  const alerts = Array.isArray(data.alerts) ? data.alerts : [];
  const unclear = Array.isArray(data.unclear) ? data.unclear : [];
  const scopeCreepAlerts = Array.isArray(data.scopeCreepAlerts) ? data.scopeCreepAlerts : [];
  const extraction = data.extraction && typeof data.extraction === 'object' ? data.extraction : {};

  // Exclude flagged items that came from verifyEvidence() so they are not double-counted with alerts.
  const organicUnclear = unclear.filter((u) => u && !u.flag);

  const missingCritical = CRITICAL_EXTRACTION_FIELDS.filter(
    ({ key }) => !isSpecified(extraction[key])
  );

  const breakdown = [];
  let rawScore = 0;

  // 1. Verified contradictions (highest risk weight)
  if (contradictions.length > 0) {
    const pts = Math.min(
      50,
      contradictions.reduce((sum, c) => sum + (c.severity === 'High' ? 25 : 18), 0)
    );
    rawScore += pts;
    breakdown.push({
      factor: 'Verified contradictions',
      count: contradictions.length,
      points: pts,
      detail: contradictions.map((c) => c.topic).join(', ')
    });
  }

  // 2. Unverified / hallucinated AI claims downgraded by deterministic verification
  if (alerts.length > 0) {
    const pts = Math.min(24, alerts.length * 12);
    rawScore += pts;
    breakdown.push({
      factor: 'Unverified AI claims downgraded',
      count: alerts.length,
      points: pts,
      detail: `${alerts.length} claim(s) lacked exact quote support and were flagged for confirmation`
    });
  }

  // 3. New scope creep detected during multi-turn client reply reconciliation
  if (scopeCreepAlerts.length > 0) {
    const pts = Math.min(30, scopeCreepAlerts.length * 15);
    rawScore += pts;
    breakdown.push({
      factor: 'Scope creep additions',
      count: scopeCreepAlerts.length,
      points: pts,
      detail: scopeCreepAlerts.map((s) => s.item).join(', ')
    });
  }

  // 4. Vague / subjective client phrasing
  if (organicUnclear.length > 0) {
    const pts = Math.min(21, organicUnclear.length * 7);
    rawScore += pts;
    breakdown.push({
      factor: 'Vague or subjective terms',
      count: organicUnclear.length,
      points: pts,
      detail: organicUnclear.slice(0, 4).map((u) => u.item).join(', ')
    });
  }

  // 5. Missing critical project specifications
  if (missingCritical.length > 0) {
    const pts = Math.min(30, missingCritical.length * 6);
    rawScore += pts;
    breakdown.push({
      factor: 'Missing critical details',
      count: missingCritical.length,
      points: pts,
      detail: missingCritical.map((f) => f.label).join(', ')
    });
  }

  const score = Math.max(0, Math.min(100, rawScore));
  const level = score >= 60 ? 'High' : score >= 30 ? 'Medium' : 'Low';

  const topDrivers = breakdown.slice(0, 2).map((b) => b.factor.toLowerCase());
  const summary =
    breakdown.length === 0
      ? 'Low scope risk: core specifications are clear with no detected contradictions.'
      : `${level} scope risk (${score}/100): primarily driven by ${topDrivers.join(' and ')}.`;

  return {
    score,
    level,
    summary,
    breakdown,
    metrics: {
      contradictionsCount: contradictions.length,
      unsupportedClaimsCount: alerts.length,
      scopeCreepCount: scopeCreepAlerts.length,
      vagueTermsCount: organicUnclear.length,
      missingCriticalCount: missingCritical.length
    }
  };
}

module.exports = {
  CRITICAL_EXTRACTION_FIELDS,
  computeScopeRisk
};