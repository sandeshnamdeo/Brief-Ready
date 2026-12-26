const mongoose = require('mongoose');

let dbState = {
  connected: false,
  mode: 'memory',
  lastError: null
};

mongoose.connection.on('connected', () => {
  dbState = { connected: true, mode: 'mongodb', lastError: null };
});

mongoose.connection.on('disconnected', () => {
  dbState.connected = false;
  dbState.mode = 'memory';
});

mongoose.connection.on('error', (err) => {
  dbState = { connected: false, mode: 'memory', lastError: err.message };
  console.error('[DB] MongoDB runtime error:', err.message);
});

async function connectDB() {
  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) {
    dbState = {
      connected: false,
      mode: 'memory',
      lastError: 'MONGODB_URI not configured'
    };
    console.warn('[DB] MONGODB_URI not set — running in temporary in-memory fallback mode.');
    return false;
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 8000,
      socketTimeoutMS: 20000
    });
    dbState = { connected: true, mode: 'mongodb', lastError: null };
    console.log('[DB] Connected to MongoDB Atlas.');
    return true;
  } catch (err) {
    dbState = { connected: false, mode: 'memory', lastError: err.message };
    console.error('[DB] MongoDB connection failed:', err.message);
    return false;
  }
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  dbState.connected = false;
}

function getDbStatus() {
  const ready = mongoose.connection.readyState === 1;
  return {
    connected: ready,
    mode: ready ? 'mongodb' : 'memory',
    lastError: ready ? null : dbState.lastError
  };
}

module.exports = { connectDB, disconnectDB, getDbStatus };