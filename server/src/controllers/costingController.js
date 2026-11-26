const costingService = require('../services/costingService');
const { asyncHandler } = require('../utils/errors');

const summary = asyncHandler(async (req, res) => {
  const data = await costingService.getProductCostSummary({
    from: req.query.from || null,
    to: req.query.to || null,
  });
  res.json(data);
});

const runDetail = asyncHandler(async (req, res) => {
  const data = await costingService.getRunCosting(req.params.runId);
  res.json({ costing: data });
});

module.exports = { summary, runDetail };
