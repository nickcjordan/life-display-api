const sendMock = jest.fn();

jest.mock('@aws-sdk/client-ssm', () => ({
  SSMClient: jest.fn(() => ({ send: sendMock })),
  GetParameterCommand: jest.fn((input) => ({ input })),
}));

import { getSecret } from '../src/services/secrets.service';

describe('getSecret', () => {
  it('asks for the decrypted value and caches it', async () => {
    sendMock.mockResolvedValue({ Parameter: { Value: 'shh' } });

    expect(await getSecret('/life-display/cached')).toBe('shh');
    expect(await getSecret('/life-display/cached')).toBe('shh');

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0].input).toEqual({
      Name: '/life-display/cached',
      WithDecryption: true,
    });
  });

  it('refuses an empty parameter name without calling AWS', async () => {
    await expect(getSecret('')).rejects.toThrow('not configured');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('throws when the parameter has no value', async () => {
    sendMock.mockResolvedValue({ Parameter: {} });

    await expect(getSecret('/life-display/empty')).rejects.toThrow('empty or missing');
  });
});
