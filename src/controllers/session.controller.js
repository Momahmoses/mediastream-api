'use strict';

const { dynamo, TABLES } = require('../config/dynamo');
const { PutCommand, GetCommand, QueryCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { success, created, error, paginated } = require('../utils/response');

async function startSession(req, res, next) {
  try {
    const { content_id, device_type, quality } = req.body;
    if (!content_id) return error(res, 'content_id is required.', 400);

    const now = new Date().toISOString();
    const sessionId = `${req.user.id}:${content_id}`;

    await dynamo.send(new PutCommand({
      TableName: TABLES.SESSIONS,
      Item: {
        pk: `USER#${req.user.id}`,
        sk: `SESSION#${content_id}`,
        sessionId,
        userId: req.user.id,
        contentId: content_id,
        deviceType: device_type || 'web',
        quality: quality || 'HD',
        progressSeconds: 0,
        completed: false,
        startedAt: now,
        updatedAt: now,
        ttl: Math.floor(Date.now() / 1000) + 30 * 24 * 3600,
      },
    }));

    return created(res, { sessionId, contentId: content_id }, 'Session started.');
  } catch (err) { next(err); }
}

async function updateProgress(req, res, next) {
  try {
    const { content_id, progress_seconds, duration_seconds } = req.body;
    if (!content_id || progress_seconds == null) return error(res, 'content_id and progress_seconds required.', 400);

    const completed = duration_seconds > 0 && progress_seconds / duration_seconds >= 0.9;
    const now = new Date().toISOString();

    await dynamo.send(new UpdateCommand({
      TableName: TABLES.SESSIONS,
      Key: { pk: `USER#${req.user.id}`, sk: `SESSION#${content_id}` },
      UpdateExpression: 'SET progressSeconds = :p, completed = :c, updatedAt = :n',
      ExpressionAttributeValues: { ':p': progress_seconds, ':c': completed, ':n': now },
    }));

    return success(res, { completed }, 'Progress updated.');
  } catch (err) { next(err); }
}

async function getContinueWatching(req, res, next) {
  try {
    const result = await dynamo.send(new QueryCommand({
      TableName: TABLES.SESSIONS,
      KeyConditionExpression: 'pk = :u AND begins_with(sk, :s)',
      FilterExpression: 'completed = :f AND progressSeconds > :min',
      ExpressionAttributeValues: { ':u': `USER#${req.user.id}`, ':s': 'SESSION#', ':f': false, ':min': 30 },
      ScanIndexForward: false,
      Limit: 20,
    }));

    const enriched = await Promise.all((result.Items || []).map(async session => {
      const c = await dynamo.send(new GetCommand({ TableName: TABLES.CONTENT, Key: { pk: `CONTENT#${session.contentId}`, sk: 'METADATA' } }));
      return { ...session, title: c.Item?.title, thumbnailUrl: c.Item?.thumbnailUrl, durationSeconds: c.Item?.durationSeconds };
    }));

    return paginated(res, enriched.filter(Boolean), {});
  } catch (err) { next(err); }
}

async function getHistory(req, res, next) {
  try {
    const result = await dynamo.send(new QueryCommand({
      TableName: TABLES.SESSIONS,
      KeyConditionExpression: 'pk = :u AND begins_with(sk, :s)',
      ExpressionAttributeValues: { ':u': `USER#${req.user.id}`, ':s': 'SESSION#' },
      ScanIndexForward: false,
      Limit: 50,
    }));
    return paginated(res, result.Items || [], {});
  } catch (err) { next(err); }
}

module.exports = { startSession, updateProgress, getContinueWatching, getHistory };
