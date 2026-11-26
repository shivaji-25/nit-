const Order = require('../models/Order');
const orderService = require('../services/orderService');
const { AppError, asyncHandler } = require('../utils/errors');

const list = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'salesman') {
    filter.salesman = req.user._id;
  }
  if (req.query.status) {
    filter.status = req.query.status;
  }

  const orders = await Order.find(filter)
    .populate('customer', 'name customerType state gstin address phone')
    .populate('salesman', 'name email')
    .populate('lines.product', 'name packSize unit hsn gstRate')
    .populate('invoice', 'invoiceNo status grandTotalPaise')
    .sort({ date: -1, createdAt: -1 });

  const enriched = await orderService.enrichOrdersWithStock(orders);
  res.json({ orders: enriched });
});

const getOne = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate('customer', 'name customerType state gstin address phone')
    .populate('salesman', 'name email')
    .populate('lines.product', 'name packSize unit hsn gstRate')
    .populate('invoice', 'invoiceNo status grandTotalPaise');
  if (!order) throw new AppError('Order not found', 404);
  if (
    req.user.role === 'salesman' &&
    String(order.salesman._id || order.salesman) !== String(req.user._id)
  ) {
    throw new AppError('Access denied', 403);
  }
  const [enriched] = await orderService.enrichOrdersWithStock([order]);
  res.json({ order: enriched });
});

const create = asyncHandler(async (req, res) => {
  const { order, duplicate } = await orderService.createOrder(req.body, req.user);
  res.status(duplicate ? 200 : 201).json({ order, duplicate });
});

const edit = asyncHandler(async (req, res) => {
  const order = await orderService.editOrder(req.params.id, req.body, req.user._id);
  res.json({ order });
});

const approve = asyncHandler(async (req, res) => {
  const order = await orderService.approveOrder(req.params.id, req.user._id, req.body);
  res.json({ order });
});

const reject = asyncHandler(async (req, res) => {
  const order = await orderService.rejectOrder(
    req.params.id,
    req.user._id,
    req.body?.reason
  );
  res.json({ order });
});

const customerSummary = asyncHandler(async (req, res) => {
  const match =
    req.user.role === 'salesman'
      ? { salesman: req.user._id, status: { $ne: 'rejected' } }
      : { status: { $ne: 'rejected' } };

  const rows = await Order.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$customer',
        orderCount: { $sum: 1 },
        totalPaise: { $sum: '$totalPaise' },
        lastOrderDate: { $max: '$date' },
      },
    },
    {
      $lookup: {
        from: 'customers',
        localField: '_id',
        foreignField: '_id',
        as: 'customer',
      },
    },
    { $unwind: '$customer' },
    {
      $project: {
        _id: 0,
        customerId: '$_id',
        customerName: '$customer.name',
        customerType: '$customer.customerType',
        state: '$customer.state',
        orderCount: 1,
        totalPaise: 1,
        lastOrderDate: 1,
      },
    },
    { $sort: { totalPaise: -1 } },
  ]);

  res.json({ items: rows });
});

module.exports = {
  list,
  getOne,
  create,
  edit,
  approve,
  reject,
  customerSummary,
};
