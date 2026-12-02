import mongoose from 'mongoose';

/** Connect to MongoDB when configured; never report an unconfigured DB as connected. */
export async function connectDatabase(uri, databaseName = 'policygate') {
  if (!uri) {
    console.warn('MONGODB_URI is not configured; database-dependent features are unavailable.');
    return false;
  }

  mongoose.set('bufferCommands', false);
  await mongoose.connect(uri, { dbName: databaseName, serverSelectionTimeoutMS: 5000 });
  return true;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}

export function getDatabaseStatus() {
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}
