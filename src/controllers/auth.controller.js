'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { dynamo, TABLES } = require('../config/dynamo');
const { PutCommand, GetCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');
const { success, created, error } = require('../utils/response');

async function register(req, res, next) {
  try {
    const { email, password, username, display_name } = req.body;
    if (!email || !password || !username) return error(res, 'email, password, and username are required.', 400);
    if (password.length < 6) return error(res, 'Password must be at least 6 characters.', 400);

    const existing = await dynamo.send(new GetCommand({ TableName: TABLES.USERS, Key: { pk: `EMAIL#${email}`, sk: 'PROFILE' } }));
    if (existing.Item) return error(res, 'Email already registered.', 409);

    const userId = uuidv4();
    const hash = await bcrypt.hash(password, 12);
    const now = new Date().toISOString();

    await dynamo.send(new PutCommand({
      TableName: TABLES.USERS,
      Item: { pk: `USER#${userId}`, sk: 'PROFILE', userId, email, passwordHash: hash, username, displayName: display_name || username, plan: 'free', createdAt: now },
    }));
    await dynamo.send(new PutCommand({
      TableName: TABLES.USERS,
      Item: { pk: `EMAIL#${email}`, sk: 'PROFILE', userId },
    }));

    const token = jwt.sign({ id: userId, email, username }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
    return created(res, { token, user: { userId, email, username, displayName: display_name || username, plan: 'free' } }, 'Account created.');
  } catch (err) { next(err); }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    if (!email || !password) return error(res, 'Email and password are required.', 400);

    const ref = await dynamo.send(new GetCommand({ TableName: TABLES.USERS, Key: { pk: `EMAIL#${email}`, sk: 'PROFILE' } }));
    if (!ref.Item) return error(res, 'Invalid credentials.', 401);

    const user = await dynamo.send(new GetCommand({ TableName: TABLES.USERS, Key: { pk: `USER#${ref.Item.userId}`, sk: 'PROFILE' } }));
    if (!user.Item) return error(res, 'Invalid credentials.', 401);

    const valid = await bcrypt.compare(password, user.Item.passwordHash);
    if (!valid) return error(res, 'Invalid credentials.', 401);

    const u = user.Item;
    const token = jwt.sign({ id: u.userId, email: u.email, username: u.username }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
    return success(res, { token, user: { userId: u.userId, email: u.email, username: u.username, displayName: u.displayName, plan: u.plan } });
  } catch (err) { next(err); }
}

async function me(req, res, next) {
  try {
    const row = await dynamo.send(new GetCommand({ TableName: TABLES.USERS, Key: { pk: `USER#${req.user.id}`, sk: 'PROFILE' } }));
    if (!row.Item) return error(res, 'User not found.', 404);
    const { passwordHash, ...safe } = row.Item;
    return success(res, safe);
  } catch (err) { next(err); }
}

module.exports = { register, login, me };
