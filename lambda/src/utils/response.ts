import { APIGatewayProxyResult } from 'aws-lambda';

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,X-Api-Key',
};

export function successResponse<T>(
  data: T,
  statusCode: number = 200
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(data),
  };
}

/**
 * A response of raw bytes. API Gateway sends them as they are only to a
 * request whose Accept header is application/octet-stream; any other gets
 * them as base64 text.
 */
export function binaryResponse(data: Buffer): APIGatewayProxyResult {
  return {
    statusCode: 200,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/octet-stream' },
    body: data.toString('base64'),
    isBase64Encoded: true,
  };
}

export function errorResponse(
  error: string,
  statusCode: number = 500,
  details?: Record<string, any>
): APIGatewayProxyResult {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify({
      error,
      ...details,
    }),
  };
}

export function corsPreflightResponse(): APIGatewayProxyResult {
  return {
    statusCode: 200,
    headers: CORS_HEADERS,
    body: '',
  };
}
