/**
 * Migration: Add payment tracking fields to existing invoices
 * Run this once to update existing invoices with payment status
 */

const mongoose = require('mongoose');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
require('dotenv').config();

async function migrateInvoicePaymentFields() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    // Get all payments grouped by invoice
    const paymentsAgg = await Payment.aggregate([
      { $group: { _id: '$invoice', totalPaid: { $sum: '$amountPaise' } } },
    ]);

    const paidByInvoice = new Map(
      paymentsAgg.map((p) => [String(p._id), p.totalPaid || 0])
    );

    // Update all invoices
    const invoices = await Invoice.find({});
    console.log(`Found ${invoices.length} invoices to update`);

    let updated = 0;
    for (const invoice of invoices) {
      const paidAmount = paidByInvoice.get(String(invoice._id)) || 0;
      const outstanding = invoice.grandTotalPaise - paidAmount;
      
      let paymentStatus = 'unpaid';
      if (outstanding <= 0) {
        paymentStatus = 'paid';
      } else if (paidAmount > 0) {
        paymentStatus = 'partial';
      }

      invoice.paidAmountPaise = paidAmount;
      invoice.outstandingPaise = outstanding;
      invoice.paymentStatus = paymentStatus;

      await invoice.save();
      updated++;
      
      if (updated % 50 === 0) {
        console.log(`Updated ${updated}/${invoices.length} invoices...`);
      }
    }

    console.log(`✅ Migration complete! Updated ${updated} invoices.`);
    process.exit(0);
  } catch (error) {
    console.error('❌ Migration failed:', error);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  migrateInvoicePaymentFields();
}

module.exports = migrateInvoicePaymentFields;
