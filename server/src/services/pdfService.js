const PDFDocument = require('pdfkit');

function fmtRs(paise) {
  return (
    'Rs ' +
    (Number(paise || 0) / 100).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function buildInvoicePdf(invoice, settings) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(18).fillColor('#1F5C3A').text(settings.companyName || 'Kaveri Traditional Snacks');
    doc.fontSize(9).fillColor('#444444').text(settings.factoryAddress || '');
    doc.text(`GSTIN: ${invoice.factoryGstin || settings.factoryGstin || '-'}  |  State: ${invoice.factoryState}`);
    const contactDetails = [settings.companyPhone, settings.companyEmail].filter(Boolean).join('  |  ');
    if (contactDetails) doc.text(contactDetails);
    doc.moveDown(0.8);

    doc.fontSize(14).fillColor('#1A1A1A').text('TAX INVOICE', { align: 'right' });
    doc.fontSize(10).text(`Invoice No: ${invoice.invoiceNo}`, { align: 'right' });
    doc.text(`Date: ${new Date(invoice.date).toLocaleDateString('en-IN')}`, { align: 'right' });
    doc.text(`Status: ${String(invoice.status).toUpperCase()}`, { align: 'right' });
    if (invoice.creditNote) {
      doc.fillColor('#DC2626').text(`Cancelled via Credit Note: ${invoice.creditNote.creditNoteNo || ''}`, { align: 'right' });
    }
    doc.fillColor('#1A1A1A').moveDown(0.8);

    doc.fontSize(10).text(`Billed To: ${invoice.customerName}`);
    if (invoice.customerAddress) doc.fontSize(9).text(invoice.customerAddress);
    doc.fontSize(9).text(
      `Customer GSTIN: ${invoice.customerGstin || 'Unregistered'}  |  Place of Supply: ${invoice.placeOfSupply}`
    );
    doc.moveDown(1);

    // Table Header
    const startY = doc.y;
    doc.fontSize(9).font('Helvetica-Bold');
    doc.text('Item', 40, startY, { width: 170 });
    doc.text('HSN', 210, startY, { width: 60 });
    doc.text('Qty', 270, startY, { width: 45, align: 'right' });
    doc.text('Rate', 315, startY, { width: 60, align: 'right' });
    doc.text('Taxable', 375, startY, { width: 70, align: 'right' });
    doc.text('GST', 445, startY, { width: 55, align: 'right' });
    doc.text('Total', 500, startY, { width: 55, align: 'right' });
    doc.moveTo(40, startY + 14).lineTo(555, startY + 14).stroke('#CCCCCC');

    doc.font('Helvetica').fontSize(9);
    let y = startY + 20;
    for (const line of invoice.lines || []) {
      const gstAmt = (line.cgstPaise || 0) + (line.sgstPaise || 0) + (line.igstPaise || 0);
      doc.text(line.productName, 40, y, { width: 170 });
      doc.text(line.hsn, 210, y, { width: 60 });
      doc.text(String(line.qtyPackets), 270, y, { width: 45, align: 'right' });
      doc.text(fmtRs(line.ratePaise), 315, y, { width: 60, align: 'right' });
      doc.text(fmtRs(line.taxablePaise), 375, y, { width: 70, align: 'right' });
      doc.text(`${line.gstRate}% (${fmtRs(gstAmt)})`, 445, y, { width: 55, align: 'right' });
      doc.text(fmtRs(line.lineTotalPaise), 500, y, { width: 55, align: 'right' });
      y += 22;
    }

    doc.moveTo(40, y + 4).lineTo(555, y + 4).stroke('#CCCCCC');
    y += 14;

    doc.fontSize(10);
    doc.text(`Taxable Value: ${fmtRs(invoice.taxableTotalPaise)}`, 340, y, { align: 'right', width: 215 });
    y += 16;
    if (invoice.taxType === 'CGST_SGST') {
      doc.text(`CGST: ${fmtRs(invoice.cgstTotalPaise)}`, 340, y, { align: 'right', width: 215 });
      y += 16;
      doc.text(`SGST: ${fmtRs(invoice.sgstTotalPaise)}`, 340, y, { align: 'right', width: 215 });
      y += 16;
    } else {
      doc.text(`IGST: ${fmtRs(invoice.igstTotalPaise)}`, 340, y, { align: 'right', width: 215 });
      y += 16;
    }
    doc.font('Helvetica-Bold').fontSize(12);
    doc.text(`Grand Total: ${fmtRs(invoice.grandTotalPaise)}`, 340, y, { align: 'right', width: 215 });
    if (settings.invoiceFooter) {
      doc.moveDown(2);
      doc.font('Helvetica').fontSize(9).fillColor('#444444').text(settings.invoiceFooter, {
        align: 'center',
      });
    }

    doc.end();
  });
}

function buildCreditNotePdf(creditNote, settings) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const inv = creditNote.invoice || {};
    const cust = creditNote.customer || {};

    doc.fontSize(18).fillColor('#1F5C3A').text(settings.companyName || 'Kaveri Traditional Snacks');
    doc.fontSize(9).fillColor('#444444').text(settings.factoryAddress || '');
    doc.text(`GSTIN: ${inv.factoryGstin || settings.factoryGstin || '-'}  |  State: ${inv.factoryState || settings.factoryState || ''}`);
    doc.moveDown(0.8);

    doc.fontSize(14).fillColor('#DC2626').text('GST CREDIT NOTE', { align: 'right' });
    doc.fontSize(10).fillColor('#1A1A1A').text(`Credit Note No: ${creditNote.creditNoteNo}`, { align: 'right' });
    doc.text(`Date: ${new Date(creditNote.date).toLocaleDateString('en-IN')}`, { align: 'right' });
    doc.text(`Against Invoice No: ${inv.invoiceNo || '-'}`, { align: 'right' });
    doc.moveDown(0.8);

    doc.fontSize(10).text(`Customer: ${cust.name || inv.customerName || '-'}`);
    doc.fontSize(9).text(
      `Customer GSTIN: ${cust.gstin || inv.customerGstin || 'Unregistered'}  |  State: ${cust.state || inv.customerState || '-'}`
    );
    doc.moveDown(0.6);
    doc.fontSize(9).fillColor('#444444').text(`Reason: ${creditNote.reason}`);
    doc.text(`Stock Returned to Inventory: ${creditNote.stockReturned ? 'Yes' : 'No'}`);
    doc.moveDown(1);

    doc.fillColor('#1A1A1A').fontSize(10);
    doc.text(`Taxable Reversed: ${fmtRs(creditNote.taxableTotalPaise)}`);
    if (creditNote.cgstTotalPaise || creditNote.sgstTotalPaise) {
      doc.text(`CGST Reversed: ${fmtRs(creditNote.cgstTotalPaise)}`);
      doc.text(`SGST Reversed: ${fmtRs(creditNote.sgstTotalPaise)}`);
    }
    if (creditNote.igstTotalPaise) {
      doc.text(`IGST Reversed: ${fmtRs(creditNote.igstTotalPaise)}`);
    }
    doc.moveDown(0.4);
    doc.font('Helvetica-Bold').fontSize(12);
    doc.text(`Total Credit Note Value: ${fmtRs(creditNote.grandTotalPaise)}`);

    if (settings.invoiceFooter) {
      doc.moveDown(2);
      doc.font('Helvetica').fontSize(9).fillColor('#444444').text(settings.invoiceFooter, { align: 'center' });
    }

    doc.end();
  });
}

module.exports = { buildInvoicePdf, buildCreditNotePdf };
