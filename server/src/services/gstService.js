const Decimal = require('decimal.js');

function normalizeState(s) {
  return String(s || '').trim().toLowerCase();
}

function getTaxType(factoryState, customerState) {
  return normalizeState(factoryState) === normalizeState(customerState)
    ? 'CGST_SGST'
    : 'IGST';
}

function calculateLineGst({ qtyPackets, ratePaise, gstRate, taxType }) {
  const taxablePaise = new Decimal(qtyPackets)
    .mul(ratePaise)
    .round()
    .toNumber();
  const totalGstPaise = new Decimal(taxablePaise)
    .mul(gstRate)
    .div(100)
    .round()
    .toNumber();

  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;

  if (taxType === 'CGST_SGST') {
    cgstPaise = Math.floor(totalGstPaise / 2);
    sgstPaise = totalGstPaise - cgstPaise;
  } else {
    igstPaise = totalGstPaise;
  }

  return {
    taxablePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    lineTotalPaise: taxablePaise + cgstPaise + sgstPaise + igstPaise,
  };
}

function calculateInvoiceTotals(lines = []) {
  return lines.reduce(
    (acc, l) => ({
      taxableTotalPaise: acc.taxableTotalPaise + l.taxablePaise,
      cgstTotalPaise: acc.cgstTotalPaise + l.cgstPaise,
      sgstTotalPaise: acc.sgstTotalPaise + l.sgstPaise,
      igstTotalPaise: acc.igstTotalPaise + l.igstPaise,
      grandTotalPaise: acc.grandTotalPaise + l.lineTotalPaise,
    }),
    {
      taxableTotalPaise: 0,
      cgstTotalPaise: 0,
      sgstTotalPaise: 0,
      igstTotalPaise: 0,
      grandTotalPaise: 0,
    }
  );
}

module.exports = {
  getTaxType,
  calculateLineGst,
  calculateInvoiceTotals,
};
