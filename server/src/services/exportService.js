const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');

async function buildExcelBuffer(report) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(report.title.slice(0, 31));

  sheet.columns = report.columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: Math.max(14, c.header.length + 4),
  }));

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1F5C3A' },
  };

  for (const row of report.rows) {
    sheet.addRow(row);
  }

  return workbook.xlsx.writeBuffer();
}

function escapeCsv(val) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildCsvBuffer(report) {
  const headers = report.columns.map((c) => escapeCsv(c.header)).join(',');
  const lines = report.rows.map((r) =>
    report.columns.map((c) => escapeCsv(r[c.key])).join(',')
  );
  return Buffer.from([headers, ...lines].join('\r\n'), 'utf-8');
}

function buildReportPdfBuffer(report, { from, to } = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 30, size: 'A4', layout: 'landscape' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(16).fillColor('#1F5C3A').text(report.title);
    doc.fontSize(9).fillColor('#555555').text(
      `Kaveri Traditional Snacks  |  Period: ${from || 'Start'} to ${to || 'Present'}  |  Rows: ${report.rows.length}`
    );
    doc.moveDown(0.8);

    const cols = report.columns;
    const usableWidth = 780;
    const colWidth = usableWidth / Math.max(1, cols.length);

    let y = doc.y;
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#1A1A1A');
    cols.forEach((c, idx) => {
      doc.text(c.header, 30 + idx * colWidth, y, { width: colWidth - 4 });
    });
    y += 18;
    doc.moveTo(30, y - 3).lineTo(810, y - 3).stroke('#CCCCCC');

    doc.font('Helvetica').fontSize(8);
    for (const row of report.rows) {
      if (y > 540) {
        doc.addPage({ margin: 30, size: 'A4', layout: 'landscape' });
        y = 35;
      }
      cols.forEach((c, idx) => {
        doc.text(String(row[c.key] ?? ''), 30 + idx * colWidth, y, {
          width: colWidth - 4,
          ellipsis: true,
        });
      });
      y += 18;
    }

    doc.end();
  });
}

module.exports = {
  buildExcelBuffer,
  buildCsvBuffer,
  buildReportPdfBuffer,
};
