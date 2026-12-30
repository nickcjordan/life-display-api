jest.mock('../src/services/secrets.service', () => ({ getSecret: jest.fn() }));

import { deflateSync } from 'zlib';
import { SCENE_HEIGHT, SCENE_WIDTH } from '../src/scene/canvas';
import { Label, neighborhood } from '../src/scene/foreground';
import { getForeground } from '../src/services/foreground.service';
import { getSecret } from '../src/services/secrets.service';

const read = getSecret as jest.Mock;
const pack = (pixels: number) => deflateSync(Buffer.alloc(pixels, Label.Near)).toString('base64');

describe('getForeground', () => {
  beforeEach(() => {
    read.mockReset();
    process.env.SCENE_FOREGROUND_PARAM = '/test/scene-foreground';
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    delete process.env.SCENE_FOREGROUND_PARAM;
    jest.restoreAllMocks();
  });

  it('uses the private drawing when there is one', async () => {
    read.mockResolvedValue(pack(SCENE_WIDTH * SCENE_HEIGHT));
    const layer = await getForeground();
    expect(read).toHaveBeenCalledWith('/test/scene-foreground');
    expect(layer.every((label) => label === Label.Near)).toBe(true);
  });

  it('draws the neighborhood when no parameter is configured', async () => {
    delete process.env.SCENE_FOREGROUND_PARAM;
    expect(await getForeground()).toBe(neighborhood);
    expect(read).not.toHaveBeenCalled();
  });

  it.each([
    ['is not stored', () => read.mockRejectedValue(Object.assign(new Error('no'), { name: 'ParameterNotFound' }))],
    ['cannot be read', () => read.mockRejectedValue(new Error('AccessDenied'))],
    ['is damaged', () => read.mockResolvedValue('not a drawing')],
    ['is the wrong size', () => read.mockResolvedValue(pack(10))],
  ])('draws the neighborhood when the private drawing %s', async (_case, arrange) => {
    arrange();
    expect(await getForeground()).toBe(neighborhood);
  });
});
