const getSecretMock = jest.fn();
jest.mock('../src/services/secrets.service', () => ({ getSecret: getSecretMock }));

import { getSpecialDays, parseSpecialDays } from '../src/services/special-days.service';

describe('special days', () => {
  it('turns the stored list into labels the display can print', () => {
    const stored = [
      { date: '03-05', name: 'Alex', kind: 'birthday' },
      { date: '06-21', name: 'Anniversary', kind: 'anniversary' },
    ];
    expect(parseSpecialDays(JSON.stringify(stored))).toEqual([
      { month: 3, day: 5, kind: 'birthday', label: "Alex's birthday" },
      { month: 6, day: 21, kind: 'anniversary', label: 'Anniversary' },
    ]);
  });

  it('leaves out entries that make no sense and keeps the rest', () => {
    const stored = [
      { date: '02-30', name: 'Alex', kind: 'birthday' },
      { date: '13-01', name: 'Alex', kind: 'birthday' },
      { date: '04-00', name: 'Alex', kind: 'birthday' },
      { date: '3-5', name: 'Alex', kind: 'birthday' },
      { date: '03-05', name: ' ', kind: 'birthday' },
      { date: '03-05', name: 'Alex', kind: 'party' },
      null,
      { date: '02-29', name: 'Sam', kind: 'birthday' },
    ];
    expect(parseSpecialDays(JSON.stringify(stored)).map((d) => d.label)).toEqual(["Sam's birthday"]);
  });

  it('answers null, and logs no names, when the list cannot be read', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation();
    const warn = jest.spyOn(console, 'warn').mockImplementation();

    getSecretMock.mockRejectedValueOnce(new Error('denied'));
    expect(await getSpecialDays()).toBeNull();
    getSecretMock.mockResolvedValueOnce('[{"name":"Alex",');
    expect(await getSpecialDays()).toBeNull();
    getSecretMock.mockResolvedValueOnce('{"name":"Alex"}');
    expect(await getSpecialDays()).toBeNull();

    expect(JSON.stringify([...log.mock.calls, ...warn.mock.calls])).not.toContain('Alex');
    log.mockRestore();
    warn.mockRestore();
  });
});
