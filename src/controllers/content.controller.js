'use strict';

const { v4: uuidv4 } = require('uuid');
const { dynamo, TABLES } = require('../config/dynamo');
const { PutCommand, GetCommand, QueryCommand, UpdateCommand, ScanCommand } = require('@aws-sdk/lib-dynamodb');
const { success, created, error, paginated } = require('../utils/response');

async function createContent(req, res, next) {
  try {
    const { title, type, genre, description, cast, director, duration_seconds, release_year, maturity_rating, thumbnail_url, trailer_url, languages } = req.body;
    if (!title || !type || !genre) return error(res, 'title, type, and genre are required.', 400);

    const contentId = uuidv4();
    const now = new Date().toISOString();
    const item = {
      pk: `CONTENT#${contentId}`, sk: 'METADATA',
      contentId, title, type, genre,
      description: description || '',
      cast: cast || [],
      director: director || '',
      durationSeconds: duration_seconds || 0,
      releaseYear: release_year || null,
      maturityRating: maturity_rating || 'G',
      thumbnailUrl: thumbnail_url || '',
      trailerUrl: trailer_url || '',
      languages: languages || ['en'],
      viewCount: 0,
      ratingAvg: 0,
      ratingCount: 0,
      isAvailable: true,
      gsi1pk: `GENRE#${genre}`,
      gsi1sk: `CONTENT#${contentId}`,
      gsi2pk: `TYPE#${type}`,
      gsi2sk: `CONTENT#${contentId}`,
      createdAt: now,
    };

    await dynamo.send(new PutCommand({ TableName: TABLES.CONTENT, Item: item }));
    return created(res, { contentId, title, type, genre }, 'Content added.');
  } catch (err) { next(err); }
}

async function getContent(req, res, next) {
  try {
    const row = await dynamo.send(new GetCommand({
      TableName: TABLES.CONTENT,
      Key: { pk: `CONTENT#${req.params.contentId}`, sk: 'METADATA' },
    }));
    if (!row.Item || !row.Item.isAvailable) return error(res, 'Content not found.', 404);

    await dynamo.send(new UpdateCommand({
      TableName: TABLES.CONTENT,
      Key: { pk: `CONTENT#${req.params.contentId}`, sk: 'METADATA' },
      UpdateExpression: 'SET viewCount = viewCount + :inc',
      ExpressionAttributeValues: { ':inc': 1 },
    }));

    return success(res, row.Item);
  } catch (err) { next(err); }
}

async function listByGenre(req, res, next) {
  try {
    const result = await dynamo.send(new QueryCommand({
      TableName: TABLES.CONTENT,
      IndexName: 'gsi1-index',
      KeyConditionExpression: 'gsi1pk = :g',
      ExpressionAttributeValues: { ':g': `GENRE#${req.params.genre}` },
      Limit: 40,
    }));
    return paginated(res, result.Items || [], { genre: req.params.genre });
  } catch (err) { next(err); }
}

async function listByType(req, res, next) {
  try {
    const result = await dynamo.send(new QueryCommand({
      TableName: TABLES.CONTENT,
      IndexName: 'gsi2-index',
      KeyConditionExpression: 'gsi2pk = :t',
      ExpressionAttributeValues: { ':t': `TYPE#${req.params.type}` },
      Limit: 40,
    }));
    return paginated(res, result.Items || [], { type: req.params.type });
  } catch (err) { next(err); }
}

async function rateContent(req, res, next) {
  try {
    const { rating } = req.body;
    if (!rating || rating < 1 || rating > 5) return error(res, 'Rating must be 1–5.', 400);

    const now = new Date().toISOString();
    const existing = await dynamo.send(new GetCommand({
      TableName: TABLES.RATINGS,
      Key: { pk: `USER#${req.user.id}`, sk: `CONTENT#${req.params.contentId}` },
    }));

    if (existing.Item) {
      const oldRating = existing.Item.rating;
      const delta = rating - oldRating;
      await Promise.all([
        dynamo.send(new PutCommand({ TableName: TABLES.RATINGS, Item: { pk: `USER#${req.user.id}`, sk: `CONTENT#${req.params.contentId}`, rating, ratedAt: now } })),
        dynamo.send(new UpdateCommand({
          TableName: TABLES.CONTENT,
          Key: { pk: `CONTENT#${req.params.contentId}`, sk: 'METADATA' },
          UpdateExpression: 'SET ratingAvg = ratingAvg + :delta',
          ExpressionAttributeValues: { ':delta': delta / (existing.Item.ratingCount || 1) },
        })),
      ]);
    } else {
      await Promise.all([
        dynamo.send(new PutCommand({ TableName: TABLES.RATINGS, Item: { pk: `USER#${req.user.id}`, sk: `CONTENT#${req.params.contentId}`, rating, ratedAt: now } })),
        dynamo.send(new UpdateCommand({
          TableName: TABLES.CONTENT,
          Key: { pk: `CONTENT#${req.params.contentId}`, sk: 'METADATA' },
          UpdateExpression: 'SET ratingCount = ratingCount + :one, ratingAvg = ratingAvg + :delta',
          ExpressionAttributeValues: { ':one': 1, ':delta': rating },
        })),
      ]);
    }

    return success(res, {}, 'Rating saved.');
  } catch (err) { next(err); }
}

async function addToWatchlist(req, res, next) {
  try {
    const { content_id } = req.body;
    if (!content_id) return error(res, 'content_id is required.', 400);
    const contentRow = await dynamo.send(new GetCommand({ TableName: TABLES.CONTENT, Key: { pk: `CONTENT#${content_id}`, sk: 'METADATA' } }));
    if (!contentRow.Item) return error(res, 'Content not found.', 404);
    await dynamo.send(new PutCommand({
      TableName: TABLES.WATCHLIST,
      Item: { pk: `USER#${req.user.id}`, sk: `CONTENT#${content_id}`, title: contentRow.Item.title, type: contentRow.Item.type, thumbnailUrl: contentRow.Item.thumbnailUrl, addedAt: new Date().toISOString() },
    }));
    return created(res, {}, 'Added to watchlist.');
  } catch (err) { next(err); }
}

async function getWatchlist(req, res, next) {
  try {
    const result = await dynamo.send(new QueryCommand({
      TableName: TABLES.WATCHLIST,
      KeyConditionExpression: 'pk = :u AND begins_with(sk, :c)',
      ExpressionAttributeValues: { ':u': `USER#${req.user.id}`, ':c': 'CONTENT#' },
      Limit: 100,
    }));
    return paginated(res, result.Items || [], {});
  } catch (err) { next(err); }
}

async function removeFromWatchlist(req, res, next) {
  try {
    const { DeleteCommand } = require('@aws-sdk/lib-dynamodb');
    await dynamo.send(new DeleteCommand({ TableName: TABLES.WATCHLIST, Key: { pk: `USER#${req.user.id}`, sk: `CONTENT#${req.params.contentId}` } }));
    return success(res, {}, 'Removed from watchlist.');
  } catch (err) { next(err); }
}

module.exports = { createContent, getContent, listByGenre, listByType, rateContent, addToWatchlist, getWatchlist, removeFromWatchlist };
