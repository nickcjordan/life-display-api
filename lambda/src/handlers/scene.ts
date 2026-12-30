import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { getForeground } from '../services/foreground.service';
import { renderScene } from '../services/scene.service';
import { weatherService } from '../services/weather.service';
import { binaryResponse, errorResponse } from '../utils/response';
import { logger } from '../utils/logger';

export async function sceneHandler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  logger.info('GET /weather/scene request', {
    sourceIp: event.requestContext.identity.sourceIp,
  });

  try {
    const now = new Date();
    const [weather, foreground] = await Promise.all([weatherService.getWeatherData(now), getForeground()]);
    const scene = renderScene(weather, now, foreground);

    logger.info('Weather scene returned successfully', { bytes: scene.length });

    return binaryResponse(scene);
  } catch (error) {
    logger.error('Failed to draw weather scene', error as Error);

    return errorResponse(
      'Failed to draw weather scene',
      500,
      { message: (error as Error).message }
    );
  }
}
