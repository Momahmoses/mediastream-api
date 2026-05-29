'use strict';
require('dotenv').config();
const app = require('./src/app');
const { connect } = require('./src/config/dynamo');
const logger = require('./src/utils/logger');
const PORT = process.env.PORT || 5008;
async function start() {
  await connect();
  app.listen(PORT, () => logger.info(`MediaStream API running on port ${PORT}`));
}
start().catch(err => { logger.error(err); process.exit(1); });
