import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { homeService } from '../services/home.service';
import { successResponse, errorResponse } from '../utils/response';
import { logger } from '../utils/logger';

export async function homeHandler(
  event: APIGatewayProxyEvent
): Promise<APIGatewayProxyResult> {
  logger.info('GET /home request', {
    sourceIp: event.requestContext.identity.sourceIp,
  });

  try {
    const homeData = await homeService.getHomeData();

    logger.info('Home data returned successfully', {
      hasWeather: homeData.weather !== null,
      headlineCount: homeData.headlines.length,
      contentHash: homeData.contentHash,
    });

    return successResponse(homeData);
  } catch (error) {
    logger.error('Failed to build home data', error as Error);

    return errorResponse(
      'Failed to build home data',
      500,
      { message: (error as Error).message }
    );
  }
}
