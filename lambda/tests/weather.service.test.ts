import { jsonResponse } from './helpers';

jest.mock('../src/services/secrets.service', () => ({
  getSecret: jest.fn(async () => 'test-owm-key'),
}));

import { weatherService } from '../src/services/weather.service';

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

const T0 = 1769900000; // fixed epoch seconds

function hour(i: number) {
  return {
    dt: T0 + i * 3600,
    temp: 50.4 + i,
    feels_like: 48.6,
    pressure: 1015,
    humidity: 60,
    dew_point: 40,
    uvi: 1,
    clouds: 20,
    visibility: 10000,
    wind_speed: 7.6,
    wind_deg: 180,
    wind_gust: 12.2,
    pop: 0.256,
    weather: [{ id: 500, main: 'Rain', description: 'light rain', icon: '10d' }],
  };
}

function day(i: number) {
  return {
    dt: T0 + i * 86400,
    sunrise: T0,
    sunset: T0 + 36000,
    moonrise: T0,
    moonset: T0 + 40000,
    moon_phase: 0.5,
    summary: 'A day',
    temp: { day: 55, min: 41.5, max: 63.5, night: 45, eve: 50, morn: 42 },
    feels_like: { day: 55, night: 45, eve: 50, morn: 42 },
    pressure: 1015,
    humidity: 55,
    dew_point: 40,
    wind_speed: 9.4,
    wind_deg: 200,
    wind_gust: 15.5,
    weather: [{ id: 800, main: 'Clear', description: 'clear sky', icon: '01d' }],
    clouds: 5,
    pop: 0.1,
    uvi: 4.26,
  };
}

const owmPayload = {
  lat: 33.0198,
  lon: -96.6989,
  timezone: 'America/Chicago',
  timezone_offset: -21600,
  current: {
    dt: T0,
    sunrise: T0 - 3600,
    sunset: T0 + 36000,
    temp: 57.49,
    feels_like: 55.51,
    pressure: 1015,
    humidity: 62,
    dew_point: 44.4,
    uvi: 2.34,
    clouds: 90,
    visibility: 10000,
    wind_speed: 8.5,
    wind_deg: 190,
    wind_gust: 14.6,
    weather: [{ id: 804, main: 'Clouds', description: 'overcast clouds', icon: '04d' }],
  },
  hourly: Array.from({ length: 48 }, (_, i) => hour(i)),
  daily: Array.from({ length: 8 }, (_, i) => day(i)),
};

describe('weatherService', () => {
  beforeEach(() => {
    fetchMock.mockResolvedValue(jsonResponse(owmPayload));
  });

  it('rounds current conditions and maps the icon name', async () => {
    const result = await weatherService.getWeatherData();

    expect(result.viewType).toBe('weather');
    expect(result.current.temperature).toBe(57);
    expect(result.current.feelsLike).toBe(56);
    expect(result.current.uvIndex).toBe(2.3);
    expect(result.current.condition).toBe('overcast clouds');
    expect(result.current.icon).toBe('cloudy');
  });

  it('returns 12 hours and every day, with precipitation as a percentage', async () => {
    const result = await weatherService.getWeatherData();

    expect(result.hourly).toHaveLength(12);
    expect(result.hourly[0].precipitationProbability).toBe(26);
    expect(result.hourly[0].icon).toBe('rain');

    expect(result.daily).toHaveLength(8);
    expect(result.daily[0].high).toBe(64);
    expect(result.daily[0].low).toBe(42);
    expect(result.daily[0].icon).toBe('clear-day');
    expect(result.daily[0].moonPhase).toBe(0.5);
  });

  it('sends the key it got from the secret store', async () => {
    await weatherService.getWeatherData();

    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('appid=test-owm-key');
    expect(url).toContain('units=imperial');
  });

  it('throws when OpenWeatherMap answers with an error status', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'Invalid API key' }, 401));

    await expect(weatherService.getWeatherData()).rejects.toThrow('OpenWeatherMap API error: 401');
  });
});
