const reportService = require('../services/reportService');
const exportService = require('../services/exportService');
const { AppError, asyncHandler } = require('../utils/errors');

const getReport = asyncHandler(async (req, res) => {
  const { type } = req.params;
  const { from = null, to = null, format = 'json' } = req.query;
  if (!['json', 'xlsx', 'csv', 'pdf'].includes(format)) {
    throw new AppError('format must be json, xlsx, csv, or pdf', 400);
  }
  const report = await reportService.getReport(type, { from, to });

  if (format === 'xlsx') {
    const buf = await exportService.buildExcelBuffer(report);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${type}.xlsx"`);
    return res.send(Buffer.from(buf));
  }

  if (format === 'csv') {
    const buf = exportService.buildCsvBuffer(report);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${type}.csv"`);
    return res.send(buf);
  }

  if (format === 'pdf') {
    const buf = await exportService.buildReportPdfBuffer(report, { from, to });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${type}.pdf"`);
    return res.send(buf);
  }

  return res.json(report);
});

const ownerDashboard = asyncHandler(async (_req, res) => {
  const data = await reportService.getOwnerDashboard();
  res.json(data);
});

module.exports = { getReport, ownerDashboard };
