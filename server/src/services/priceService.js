const Product = require('../models/Product');
const PriceList = require('../models/PriceList');
const { AppError } = require('../utils/errors');

async function resolvePricePaise(productId, customerId = null, session = null) {
  if (customerId) {
    const customerEntry = await PriceList.findOne({
      product: productId,
      customer: customerId,
    }).session(session);
    if (customerEntry) return customerEntry.pricePaise;
  }

  const defaultEntry = await PriceList.findOne({
    product: productId,
    customer: null,
  }).session(session);
  if (defaultEntry) return defaultEntry.pricePaise;

  const product = await Product.findById(productId).session(session);
  if (!product) {
    throw new AppError('Product not found for price resolution', 404);
  }
  return product.sellingPricePaise;
}

module.exports = { resolvePricePaise };
