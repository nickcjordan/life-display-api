import { createHash } from 'crypto';
import { HomeResponse, HomeWeather, HomeHour, HomeHeadline } from '../models/home';
import { WeatherResponse } from '../models/weather';
import { weatherService } from './weather.service';
import { newsService } from './news.service';
import { getSpecialDays, specialDaysOn } from './special-days.service';
import { highlightsFor } from './outlook';
import { sceneStage } from './scene.service';
import { logger } from '../utils/logger';

const TIMEZONE = process.env.TIMEZONE || 'America/Chicago';

const HEADLINE_COUNT = 3;
const HOUR_STEPS = 6;
const HOURS_PER_STEP = 2;

export class HomeService {
  /**
   * Builds the home dashboard from the weather and news services.
   *
   * One of the two may fail: the response then carries what is available
   * (`weather: null` or `headlines: []`). If both fail, this throws.
   */
  async getHomeData(now: Date = new Date()): Promise<HomeResponse> {
    // getSpecialDays never fails: it answers null instead
    const specialDaysRequest = getSpecialDays();
    const [weatherResult, newsResult] = await Promise.allSettled([
      weatherService.getWeatherData(now),
      newsService.getNewsData(now),
    ]);
    const specialDays = await specialDaysRequest;
    const today = specialDays && specialDaysOn(specialDays, now, TIMEZONE);

    if (weatherResult.status === 'rejected' && newsResult.status === 'rejected') {
      throw new Error('Weather and news are both unavailable');
    }

    let weather: HomeWeather | null = null;
    let scene: string | null = null;
    if (weatherResult.status === 'fulfilled') {
      weather = this.summariseWeather(weatherResult.value, now);
      scene = sceneStage(weatherResult.value, now);
    } else {
      logger.warn('Home: weather unavailable', { reason: String(weatherResult.reason) });
    }

    let headlines: HomeHeadline[] = [];
    if (newsResult.status === 'fulfilled') {
      headlines = newsResult.value.articles.slice(0, HEADLINE_COUNT).map((article) => ({
        title: article.title,
        source: article.source,
        publishedAt: article.publishedAt,
      }));
    } else {
      logger.warn('Home: news unavailable', { reason: String(newsResult.reason) });
    }

    const date = {
      dayOfWeek: now.toLocaleDateString('en-US', { weekday: 'long', timeZone: TIMEZONE }),
      monthDay: now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: TIMEZONE }),
    };

    const contentHash = createHash('sha1')
      .update(JSON.stringify({ date, today, weather, scene, headlines }))
      .digest('hex')
      .slice(0, 12);

    return {
      viewType: 'home',
      date,
      today,
      weather,
      headlines,
      contentHash,
      time: now.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: TIMEZONE,
      }),
      timestamp: now.toISOString(),
    };
  }

  private summariseWeather(data: WeatherResponse, now: Date): HomeWeather {
    // hourly[0] is the hour already under way, so the steps start at the
    // next one. Each step shows its first hour and the higher rain chance
    // of the hours it covers.
    const hours: HomeHour[] = [];
    for (let step = 0; step < HOUR_STEPS; step++) {
      const covered = data.hourly.slice(1 + step * HOURS_PER_STEP, 1 + (step + 1) * HOURS_PER_STEP);
      if (covered.length === 0) break;

      hours.push({
        time: covered[0].time.replace(/:\d{2}/, ''),
        temperature: covered[0].temperature,
        icon: covered[0].icon,
        rainChance: Math.max(...covered.map((hour) => hour.precipitationProbability)),
      });
    }

    const today = data.daily[0];
    const tomorrow = data.daily[1];

    return {
      location: data.location,
      temperature: data.current.temperature,
      feelsLike: data.current.feelsLike,
      condition: data.current.condition,
      icon: data.current.icon,
      high: today ? today.high : data.current.temperature,
      low: today ? today.low : data.current.temperature,
      rainChance: today ? today.precipitationProbability : 0,
      windSpeed: data.current.windSpeed,
      highlights: highlightsFor(data, now),
      alert: data.alerts.length > 0 ? { event: data.alerts[0].event, until: data.alerts[0].until } : null,
      hours,
      tomorrow: tomorrow
        ? {
            dayOfWeek: tomorrow.dayOfWeek,
            high: tomorrow.high,
            low: tomorrow.low,
            condition: tomorrow.condition,
            icon: tomorrow.icon,
            rainChance: tomorrow.precipitationProbability,
          }
        : null,
    };
  }
}

// Singleton instance
export const homeService = new HomeService();
