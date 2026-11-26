const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models/User');
const { AppError } = require('../utils/errors');

async function auth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) {
      return next(new AppError('Authentication required', 401));
    }

    const payload = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(payload.sub).select('-passwordHash');
    if (!user || !user.active) {
      return next(new AppError('User account is inactive or missing', 401));
    }
    req.user = user;
    return next();
  } catch (err) {
    return next(new AppError('Invalid or expired token', 401));
  }
}

function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(`Access denied for role '${req.user.role}'`, 403)
      );
    }
    return next();
  };
}

module.exports = { auth, requireRole };
