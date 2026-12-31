jest.mock('../src/services/weather.service', () => ({
  weatherService: { getWeatherData: jest.fn() },
}));
jest.mock('../src/services/news.service', () => ({
  newsService: { getNewsData: jest.fn() },
}));
jest.mock('../src/services/special-days.service', () => ({
  ...jest.requireActual('../src/services/special-days.service'),
  getSpecialDays: jest.fn(),
}));

import { getSpecialDays } from '../src/services/special-days.service';
import { homeService } from '../src/services/home.service';
import { weatherService } from '../src/services/weather.service';
import { newsService } from '../src/services/news.service';

const getWeather = weatherService.getWeatherData as jest.Mock;
const getNews = newsService.getNewsData as jest.Mock;
const getDays = getSpecialDays as jest.Mock;

// 3:07 PM on Tuesday 29 December 2026 in America/Chicago.
const NOW = new Date('2026-12-29T21:07:00.000Z');

function weatherFixture(currentTemp = 58) {
  const hourly = Array.from({ length: 12 }, (_, i) => ({
    time: `${((14 + i) % 12) || 12}:00 ${14 + i < 24 ? 'PM' : 'AM'}`,
    temperature: 60 - i,
    icon: i < 6 ? 'cloudy' : 'rain',
    precipitationProbability: i * 5,
  }));

  return {
    viewType: 'weather',
    location: 'Plano, TX',
    timezone: 'America/Chicago',
    current: { temperature: currentTemp, feelsLike: 55, condition: 'clear sky', icon: 'clear-day', windSpeed: 5, sunrise: '2026-12-29T13:29:00.000Z', sunset: '2026-12-29T23:28:27.000Z' },
    hourly,
    alerts: [] as Array<{ event: string; sender: string; start: string; end: string; until: string }>,
    daily: [
      { dayOfWeek: 'Tuesday', high: 58, low: 32, condition: 'clear sky', icon: 'clear-day', precipitationProbability: 5 },
      { dayOfWeek: 'Wednesday', high: 62, low: 38, condition: 'few clouds', icon: 'partly-cloudy-day', precipitationProbability: 0 },
    ],
    timestamp: NOW.toISOString(),
  };
}

function newsFixture() {
  return {
    viewType: 'news',
    articles: [1, 2, 3, 4, 5].map((n) => ({
      title: `Headline ${n}`,
      description: `Blurb ${n}`,
      source: `Source ${n}`,
      topic: 'National',
      url: `https://example.com/${n}`,
      publishedAt: '2026-12-29T18:00:00Z',
    })),
    timestamp: NOW.toISOString(),
  };
}

describe('homeService', () => {
  beforeEach(() => {
    getWeather.mockReset();
    getNews.mockReset();
    getWeather.mockResolvedValue(weatherFixture());
    getNews.mockResolvedValue(newsFixture());
    getDays.mockReset();
    getDays.mockResolvedValue([]);
  });

  it("carries only today's birthdays and anniversaries, by the local date", async () => {
    const alex = { month: 12, day: 29, kind: 'birthday', label: "Alex's birthday" };
    const sam = { month: 12, day: 30, kind: 'birthday', label: "Sam's birthday" };
    const plain = await homeService.getHomeData(NOW);
    getDays.mockResolvedValue([alex, sam]);

    const home = await homeService.getHomeData(NOW);
    expect(home.today).toEqual([alex]);
    expect(home.contentHash).not.toBe(plain.contentHash);
    // 11 PM in Texas, when it is already the 30th in UTC
    expect((await homeService.getHomeData(new Date('2026-12-30T05:00:00Z'))).today).toEqual([alex]);
  });

  it('still answers when the special days cannot be read', async () => {
    getDays.mockResolvedValue(null);
    const home = await homeService.getHomeData(NOW);
    expect(home.today).toBeNull();
    expect(home.weather).not.toBeNull();
  });

  it('gives the local date and time', async () => {
    const home = await homeService.getHomeData(NOW);

    expect(home.viewType).toBe('home');
    expect(home.date).toEqual({ dayOfWeek: 'Tuesday', monthDay: 'December 29' });
    expect(home.time).toBe('3:07 PM');
    expect(home.timestamp).toBe(NOW.toISOString());
  });

  it('summarises current weather with today and tomorrow', async () => {
    const { weather } = await homeService.getHomeData(NOW);

    expect(weather).toMatchObject({
      location: 'Plano, TX',
      temperature: 58,
      feelsLike: 55,
      condition: 'clear sky',
      high: 58,
      low: 32,
      rainChance: 5,
    });
    expect(weather?.tomorrow).toEqual({
      dayOfWeek: 'Wednesday',
      high: 62,
      low: 38,
      condition: 'few clouds',
      icon: 'partly-cloudy-day',
      rainChance: 0,
    });
  });

  it('covers the next twelve hours in six two-hour steps, skipping the current hour', async () => {
    const { weather } = await homeService.getHomeData(NOW);
    const hours = weather?.hours ?? [];

    expect(hours).toHaveLength(6);
    // hourly[1] is 3 PM: the first step starts there, without the minutes.
    expect(hours[0]).toEqual({ time: '3 PM', temperature: 59, icon: 'cloudy', rainChance: 10 });
    expect(hours.map((hour) => hour.time)).toEqual(['3 PM', '5 PM', '7 PM', '9 PM', '11 PM', '1 AM']);
    // The last step has only one hour left to cover (hourly[11]).
    expect(hours[5].rainChance).toBe(55);
  });

  it('reports the higher rain chance of the two hours in a step', async () => {
    const fixture = weatherFixture();
    fixture.hourly[1].precipitationProbability = 10;
    fixture.hourly[2].precipitationProbability = 80;
    getWeather.mockResolvedValue(fixture);

    const { weather } = await homeService.getHomeData(NOW);
    expect(weather?.hours[0].rainChance).toBe(80);
  });

  it('has no alert when none is in force', async () => {
    const { weather } = await homeService.getHomeData(NOW);
    expect(weather?.alert).toBeNull();
  });

  it('carries the first weather alert and changes the content hash for it', async () => {
    const calm = await homeService.getHomeData(NOW);

    const fixture = weatherFixture();
    fixture.alerts = [
      { event: 'Winter Storm Warning', sender: 'NWS Fort Worth TX', start: '2026-12-29T18:00:00.000Z', end: '2026-12-30T12:00:00.000Z', until: 'until Wed 6:00 AM' },
      { event: 'Wind Advisory', sender: 'NWS Fort Worth TX', start: '2026-12-29T20:00:00.000Z', end: '2026-12-30T00:00:00.000Z', until: 'until 6:00 PM' },
    ];
    getWeather.mockResolvedValue(fixture);

    const stormy = await homeService.getHomeData(NOW);
    expect(stormy.weather?.alert).toEqual({ event: 'Winter Storm Warning', until: 'until Wed 6:00 AM' });
    expect(stormy.contentHash).not.toBe(calm.contentHash);
  });

  it('keeps the top three headlines without their descriptions', async () => {
    const { headlines } = await homeService.getHomeData(NOW);

    expect(headlines).toEqual([
      { title: 'Headline 1', source: 'Source 1', publishedAt: '2026-12-29T18:00:00Z' },
      { title: 'Headline 2', source: 'Source 2', publishedAt: '2026-12-29T18:00:00Z' },
      { title: 'Headline 3', source: 'Source 3', publishedAt: '2026-12-29T18:00:00Z' },
    ]);
  });

  it('still answers when news fails', async () => {
    getNews.mockRejectedValue(new Error('No news source could be reached'));

    const home = await homeService.getHomeData(NOW);
    expect(home.weather).not.toBeNull();
    expect(home.headlines).toEqual([]);
  });

  it('still answers when weather fails', async () => {
    getWeather.mockRejectedValue(new Error('OpenWeatherMap API error: 401 Unauthorized'));

    const home = await homeService.getHomeData(NOW);
    expect(home.weather).toBeNull();
    expect(home.headlines).toHaveLength(3);
  });

  it('fails when both weather and news fail', async () => {
    getWeather.mockRejectedValue(new Error('weather down'));
    getNews.mockRejectedValue(new Error('news down'));

    await expect(homeService.getHomeData(NOW)).rejects.toThrow('both unavailable');
  });

  it('keeps the content hash when only the clock has moved', async () => {
    const first = await homeService.getHomeData(NOW);
    const later = await homeService.getHomeData(new Date(NOW.getTime() + 20 * 60 * 1000));

    expect(later.time).not.toBe(first.time);
    expect(later.contentHash).toBe(first.contentHash);
    expect(first.contentHash).toMatch(/^[0-9a-f]{12}$/);
  });

  it('changes the content hash when the weather changes', async () => {
    const first = await homeService.getHomeData(NOW);
    getWeather.mockResolvedValue(weatherFixture(59));
    const second = await homeService.getHomeData(NOW);

    expect(second.contentHash).not.toBe(first.contentHash);
  });

  it('changes the content hash when the scene goes from day to sunset', async () => {
    const { sunset } = weatherFixture(57).current;
    const at = (minutes: number) => new Date(Date.parse(sunset) + minutes * 60 * 1000);
    const day = await homeService.getHomeData(at(-40));
    const low = await homeService.getHomeData(at(-30));
    const dusk = await homeService.getHomeData(at(10));

    expect(new Set([day, low, dusk].map((home) => home.contentHash)).size).toBe(3);
  });

  it('changes the content hash when the date changes', async () => {
    const first = await homeService.getHomeData(NOW);
    const nextDay = await homeService.getHomeData(new Date(NOW.getTime() + 24 * 60 * 60 * 1000));

    expect(nextDay.contentHash).not.toBe(first.contentHash);
  });
});
