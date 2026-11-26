const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models/User');
const { AppError, asyncHandler } = require('../utils/errors');

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    throw new AppError('Email and password are required', 400);
  }

  const user = await User.findOne({ email: String(email).toLowerCase().trim() });
  if (!user || !user.active) {
    throw new AppError('Invalid email or password', 401);
  }

  const valid = await user.verifyPassword(String(password));
  if (!valid) {
    throw new AppError('Invalid email or password', 401);
  }

  const token = jwt.sign(
    { sub: user._id.toString(), role: user.role, name: user.name },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  res.json({
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
    },
  });
});

const me = asyncHandler(async (req, res) => {
  res.json({ user: req.user });
});

const listUsers = asyncHandler(async (req, res) => {
  const filter = { active: true };
  if (req.query.role) {
    filter.role = req.query.role;
  }
  const users = await User.find(filter).select('-passwordHash').sort({ name: 1 });
  res.json({ users });
});

module.exports = { login, me, listUsers };
