import { handler } from '../src/index';
import { makeEvent, fakeContext } from './helpers';

describe('router', () => {
  it('answers CORS preflight without calling a handler', async () => {
    const res = await handler(makeEvent('OPTIONS', '/weather'), fakeContext);
    expect(res.statusCode).toBe(200);
    expect(res.headers?.['Access-Control-Allow-Origin']).toBe('*');
  });

  it('serves GET /time', async () => {
    const res = await handler(makeEvent('GET', '/time'), fakeContext);
    expect(res.statusCode).toBe(200);

    const body = JSON.parse(res.body);
    expect(body.viewType).toBe('time');
    expect(body.greeting).toMatch(/^Good (morning|afternoon|evening)$/);
    expect(body.time).toMatch(/^\d{1,2}:\d{2}:\d{2} (AM|PM)$/);
  });

  it('rejects an unknown route with 405', async () => {
    const res = await handler(makeEvent('GET', '/config/{deviceId}'), fakeContext);
    expect(res.statusCode).toBe(405);
  });

  it('rejects a non-GET method on a known route with 405', async () => {
    const res = await handler(makeEvent('POST', '/news'), fakeContext);
    expect(res.statusCode).toBe(405);
  });
});
