'use strict';

const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');
const logger = require('../utils/logger');

const clientConfig = {
  region: process.env.AWS_REGION || 'us-east-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
};

if (process.env.DYNAMODB_ENDPOINT) {
  clientConfig.endpoint = process.env.DYNAMODB_ENDPOINT;
}

const raw = new DynamoDBClient(clientConfig);

const dynamo = DynamoDBDocumentClient.from(raw, {
  marshallOptions: { removeUndefinedValues: true },
});

async function connect() {
  logger.info(`DynamoDB client ready — region: ${clientConfig.region}`);
}

// Table names
const TABLES = {
  CONTENT: 'mediastream_content',
  USERS: 'mediastream_users',
  SESSIONS: 'mediastream_sessions',
  WATCHLIST: 'mediastream_watchlist',
  RATINGS: 'mediastream_ratings',
};

module.exports = { dynamo, raw, connect, TABLES };
