import { Foreground, decodeForeground, neighborhood } from '../scene/foreground';
import { logger } from '../utils/logger';
import { getSecret } from './secrets.service';

/**
 * The drawing in front of the sky. A private one, such as the owner's own
 * house, can be kept in Parameter Store, in the format decodeForeground reads.
 * Without one, or if it cannot be used, it is the neighborhood in this repo.
 */
export async function getForeground(): Promise<Foreground> {
  const parameterName = process.env.SCENE_FOREGROUND_PARAM;
  if (!parameterName) return neighborhood;

  try {
    return decodeForeground(await getSecret(parameterName));
  } catch (error) {
    if ((error as Error).name === 'ParameterNotFound') {
      logger.debug('No private foreground is stored; drawing the neighborhood');
    } else {
      logger.error('Cannot use the private foreground; drawing the neighborhood', error as Error);
    }
    return neighborhood;
  }
}
