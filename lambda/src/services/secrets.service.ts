import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';
import { logger } from '../utils/logger';

/**
 * Third-party API keys live in SSM Parameter Store as SecureStrings, not in
 * Lambda environment variables or Terraform. The Lambda's role may read only
 * the parameters it needs (see terraform/lambda.tf).
 *
 * @aws-sdk/client-ssm is provided by the Lambda Node.js runtime, so it is not
 * bundled into the deployment zip.
 */

// How long a decrypted value is reused before it is fetched again. Short
// enough that a rotated key is picked up without a redeploy, long enough that
// a warm container does not call SSM on every request.
const CACHE_TTL_MS = 5 * 60 * 1000;

const client = new SSMClient({});
const cache = new Map<string, { value: string; expiresAt: number }>();

export async function getSecret(parameterName: string): Promise<string> {
  if (!parameterName) {
    throw new Error('Secret parameter name is not configured');
  }

  const cached = cache.get(parameterName);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  logger.debug('Reading secret from Parameter Store', { parameterName });

  const result = await client.send(
    new GetParameterCommand({ Name: parameterName, WithDecryption: true })
  );

  const value = result.Parameter?.Value;
  if (!value) {
    throw new Error(`Parameter ${parameterName} is empty or missing`);
  }

  cache.set(parameterName, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}
