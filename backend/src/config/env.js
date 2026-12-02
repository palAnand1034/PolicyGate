import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
dotenv.config({ path: resolve(projectRoot, '.env') });

/** Read and validate the server configuration from environment variables. */
export function getConfig(env = process.env) {
  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid TCP port.');
  }

  return {
    nodeEnv: env.NODE_ENV ?? 'development',
    port,
    clientOrigin: env.CLIENT_ORIGIN ?? 'http://localhost:5173',
    mongoUri: env.MONGODB_URI ?? '',
    mongoDatabase: env.MONGODB_DATABASE ?? 'policygate',
    mongoTestUri: env.MONGODB_TEST_URI ?? '',
    mongoTestDatabase: env.MONGODB_TEST_DATABASE ?? 'policygate_test',
    sessionSecret: env.SESSION_SECRET ?? ''
  };
}
