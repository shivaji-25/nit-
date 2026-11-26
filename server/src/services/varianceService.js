const Decimal = require('decimal.js');

function computeVariance(planned, actual, tolerancePct = 3) {
  const p = new Decimal(planned || 0);
  const a = new Decimal(actual || 0);
  const tol = new Decimal(tolerancePct ?? 3);

  let variancePct;
  if (p.eq(0)) {
    variancePct = a.gt(0) ? 100 : 0;
  } else {
    variancePct = a
      .minus(p)
      .div(p)
      .mul(100)
      .toDecimalPlaces(2)
      .toNumber();
  }

  const flagged = new Decimal(variancePct).abs().gt(tol);
  return { variancePct, flagged };
}

function evaluateRunVariances({
  issuedMaterials = [],
  expectedOutput,
  actualGoodOutput,
  tolerancePct = 3,
}) {
  const evaluatedMaterials = issuedMaterials.map((m) => {
    const { variancePct, flagged } = computeVariance(
      m.plannedQty,
      m.actualQty,
      tolerancePct
    );
    return {
      ...m,
      variancePct,
      flagged,
    };
  });

  const yieldVar = computeVariance(
    expectedOutput,
    actualGoodOutput,
    tolerancePct
  );

  const hasAlerts =
    yieldVar.flagged || evaluatedMaterials.some((m) => m.flagged);

  return {
    issuedMaterials: evaluatedMaterials,
    yieldVariancePct: yieldVar.variancePct,
    yieldFlagged: yieldVar.flagged,
    hasAlerts,
    tolerancePctUsed: Number(tolerancePct),
  };
}

module.exports = {
  computeVariance,
  evaluateRunVariances,
};
