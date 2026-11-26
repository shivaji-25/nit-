const mongoose = require('mongoose');
const Decimal = require('decimal.js');
const Order = require('../models/Order');
const Customer = require('../models/Customer');
const Product = require('../models/Product');
const Settings = require('../models/Settings');
const AuditLog = require('../models/AuditLog');
const { Counter } = require('../models/Counter');
const unitService = require('./unitService');
const priceService = require('./priceService');
const stockService = require('./stockService');
const gstService = require('./gstService');
const { AppError } = require('../utils/errors');

async function createOrder(payload, user) {
  const { customer: customerId, lines = [], date = new Date(), clientOrderId, notes = '' } =
    payload || {};

  if (!customerId) throw new AppError('customer is required', 400);
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new AppError('Order must contain at least one product line', 400);
  }

  if (clientOrderId) {
    const existing = await Order.findOne({ clientOrderId })
      .populate('customer', 'name customerType state gstin')
      .populate('salesman', 'name email')
      .populate('lines.product', 'name packSize unit hsn gstRate');
    if (existing) {
      return { order: existing, duplicate: true };
    }
  }

  const session = await mongoose.startSession();
  let orderId;

  try {
    await session.withTransaction(async () => {
      const customer = await Customer.findById(customerId).session(session);
      if (!customer) throw new AppError('Customer not found', 404);

      if (
        user.role === 'salesman' &&
        customer.assignedSalesman &&
        String(customer.assignedSalesman) !== String(user._id)
      ) {
        throw new AppError('Customer is not assigned to this salesman', 403);
      }

      const processedLines = [];
      for (const line of lines) {
        const product = await Product.findById(line.product).session(session);
        if (!product) throw new AppError(`Product not found: ${line.product}`, 404);
        const qty = Number(line.qty);
        if (!(qty > 0)) throw new AppError('Line qty must be positive', 400);
        const unit = line.unit === 'carton' ? 'carton' : 'packet';
        const qtyPackets = unitService.convert(qty, unit, 'packet');

        const pricePaise =
          line.pricePaise !== undefined
            ? Number(line.pricePaise)
            : await priceService.resolvePricePaise(product._id, customer._id, session);
        if (!Number.isInteger(pricePaise) || pricePaise < 0) {
          throw new AppError('pricePaise must be integer paise >= 0', 400);
        }

        const lineTotalPaise = new Decimal(qtyPackets)
          .mul(pricePaise)
          .round()
          .toNumber();

        processedLines.push({
          product: product._id,
          productName: product.name,
          qty,
          unit,
          qtyPackets,
          pricePaise,
          lineTotalPaise,
        });
      }

      const totalPaise = processedLines.reduce((s, l) => s + l.lineTotalPaise, 0);
      const orderNo = await Counter.nextNumber('ord', date, session);

      const [created] = await Order.create(
        [
          {
            orderNo,
            ...(clientOrderId ? { clientOrderId } : {}),
            salesman: user._id,
            customer: customer._id,
            date: new Date(date),
            lines: processedLines,
            totalPaise,
            status: 'submitted',
            notes,
          },
        ],
        { session }
      );
      orderId = created._id;
    });

    const populated = await Order.findById(orderId)
      .populate('customer', 'name customerType state gstin')
      .populate('salesman', 'name email')
      .populate('lines.product', 'name packSize unit hsn gstRate');

    return { order: populated, duplicate: false };
  } finally {
    await session.endSession();
  }
}

async function enrichOrdersWithStock(orders) {
  const settings = await Settings.getSingleton();
  const productIds = new Set();
  for (const o of orders) {
    for (const l of o.lines || []) {
      const pid = l.product?._id || l.product;
      if (pid) productIds.add(String(pid));
    }
  }

  const balanceMap = new Map();
  await Promise.all(
    Array.from(productIds).map(async (pid) => {
      const bal = await stockService.getBalance(pid);
      balanceMap.set(pid, bal.qty);
    })
  );

  return orders.map((orderDoc) => {
    const o = orderDoc.toObject ? orderDoc.toObject() : { ...orderDoc };
    let maxShortage = 0;
    const enrichedLines = (o.lines || []).map((l) => {
      const pid = String(l.product?._id || l.product);
      const availablePackets = balanceMap.get(pid) ?? 0;
      const shortagePackets = Math.max(0, l.qtyPackets - availablePackets);
      if (shortagePackets > maxShortage) maxShortage = shortagePackets;
      return {
        ...l,
        availablePackets,
        shortagePackets,
      };
    });

    const custState = o.customer?.state || settings.factoryState;
    const taxTypePreview = gstService.getTaxType(settings.factoryState, custState);

    return {
      ...o,
      lines: enrichedLines,
      stockStatus: maxShortage > 0 ? 'shortage' : 'sufficient',
      shortagePackets: maxShortage,
      stockLabel:
        maxShortage > 0 ? `Shortage of ${maxShortage} packets` : 'Sufficient',
      taxTypePreview,
    };
  });
}

async function editOrder(orderId, payload, userId) {
  const { lines, notes, reason = '' } = payload || {};
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);
      if (!order) throw new AppError('Order not found', 404);
      if (!['submitted', 'approved'].includes(order.status)) {
        throw new AppError(`Cannot edit order in status '${order.status}'`, 400);
      }

      const before = {
        lines: order.lines.map((l) => l.toObject()),
        totalPaise: order.totalPaise,
        notes: order.notes,
      };

      if (Array.isArray(lines) && lines.length > 0) {
        const newLines = [];
        for (const l of lines) {
          const product = await Product.findById(l.product).session(session);
          if (!product) throw new AppError(`Product not found: ${l.product}`, 404);
          const qty = Number(l.qty);
          if (!(qty > 0)) throw new AppError('qty must be positive', 400);
          const unit = l.unit === 'carton' ? 'carton' : 'packet';
          const qtyPackets = unitService.convert(qty, unit, 'packet');
          const pricePaise = Number(l.pricePaise);
          if (!Number.isInteger(pricePaise) || pricePaise < 0) {
            throw new AppError('pricePaise must be integer paise', 400);
          }
          newLines.push({
            product: product._id,
            productName: product.name,
            qty,
            unit,
            qtyPackets,
            pricePaise,
            lineTotalPaise: new Decimal(qtyPackets).mul(pricePaise).round().toNumber(),
          });
        }
        order.lines = newLines;
        order.totalPaise = newLines.reduce((s, l) => s + l.lineTotalPaise, 0);
      }
      if (notes !== undefined) order.notes = notes;
      await order.save({ session });

      await AuditLog.create(
        [
          {
            entityType: 'Order',
            entityId: order._id,
            action: 'update',
            userId,
            before,
            after: {
              lines: order.lines.map((l) => l.toObject()),
              totalPaise: order.totalPaise,
              notes: order.notes,
            },
            reason: reason || 'Order updated',
          },
        ],
        { session }
      );
    });

    const updated = await Order.findById(orderId)
      .populate('customer', 'name customerType state gstin')
      .populate('salesman', 'name email')
      .populate('lines.product', 'name packSize unit hsn gstRate')
      .populate('invoice', 'invoiceNo status grandTotalPaise');
    return (await enrichOrdersWithStock([updated]))[0];
  } finally {
    await session.endSession();
  }
}

async function approveOrder(orderId, userId, { allowShortage = false } = {}) {
  const order = await Order.findById(orderId)
    .populate('customer', 'name customerType state gstin')
    .populate('salesman', 'name email')
    .populate('lines.product', 'name packSize unit hsn gstRate');
  if (!order) throw new AppError('Order not found', 404);
  if (order.status !== 'submitted') {
    throw new AppError(`Cannot approve order in status '${order.status}'`, 400);
  }

  const [enriched] = await enrichOrdersWithStock([order]);
  if (enriched.shortagePackets > 0 && !allowShortage) {
    throw new AppError(
      `Cannot approve order: ${enriched.stockLabel}`,
      400,
      { shortagePackets: enriched.shortagePackets }
    );
  }

  order.status = 'approved';
  order.approvedBy = userId;
  order.approvedAt = new Date();
  await order.save();

  const fresh = await Order.findById(order._id)
    .populate('customer', 'name customerType state gstin')
    .populate('salesman', 'name email')
    .populate('lines.product', 'name packSize unit hsn gstRate')
    .populate('invoice', 'invoiceNo status grandTotalPaise');
  return (await enrichOrdersWithStock([fresh]))[0];
}

async function rejectOrder(orderId, userId, reason) {
  if (!reason || !String(reason).trim()) {
    throw new AppError('Rejection reason is required', 400);
  }
  const order = await Order.findById(orderId);
  if (!order) throw new AppError('Order not found', 404);
  if (!['submitted', 'approved'].includes(order.status)) {
    throw new AppError(`Cannot reject order in status '${order.status}'`, 400);
  }

  order.status = 'rejected';
  order.rejectionReason = String(reason).trim();
  order.approvedBy = userId;
  order.approvedAt = new Date();
  await order.save();

  const fresh = await Order.findById(order._id)
    .populate('customer', 'name customerType state gstin')
    .populate('salesman', 'name email')
    .populate('lines.product', 'name packSize unit hsn gstRate')
    .populate('invoice', 'invoiceNo status grandTotalPaise');
  return (await enrichOrdersWithStock([fresh]))[0];
}

module.exports = {
  createOrder,
  enrichOrdersWithStock,
  editOrder,
  approveOrder,
  rejectOrder,
};
