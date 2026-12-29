import { APIGatewayProxyEvent, Context } from 'aws-lambda';

/** A minimal API Gateway proxy event for the given method and resource. */
export function makeEvent(httpMethod: string, resource: string): APIGatewayProxyEvent {
  return {
    httpMethod,
    resource,
    path: resource,
    headers: {},
    multiValueHeaders: {},
    queryStringParameters: null,
    multiValueQueryStringParameters: null,
    pathParameters: null,
    stageVariables: null,
    body: null,
    isBase64Encoded: false,
    requestContext: { identity: { sourceIp: '127.0.0.1' } },
  } as unknown as APIGatewayProxyEvent;
}

export const fakeContext = { awsRequestId: 'test-request' } as unknown as Context;

/** A fetch Response stand-in that returns the given JSON body. */
export function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}
