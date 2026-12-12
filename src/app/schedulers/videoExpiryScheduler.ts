/**
 * Video Expiry Scheduler
 * 
 * Handles automatic deletion/hiding of expired videos and episodes
 * Runs periodically to check for expired content and process them
 */

import mongoose from 'mongoose';
import { WatchVideo } from '../modules/watch-videos/watch-videos.model';
import Event from '../modules/events/events.model';
import Movie from '../modules/movies/movies.model';

/**
 * Process expired content (Videos, Events, Trade Movies)
 * - Hides content that has passed their visibleUntil date
 * - Deletes content with autoDeleteOnExpiry flag set to true
 */
export const processExpiredContent = async (): Promise<{
  videos: { hidden: number; deleted: number };
  events: { hidden: number; deleted: number };
  movies: { hidden: number; deleted: number };
  errors: string[];
}> => {
  const now = new Date();
  const result = {
    videos: { hidden: 0, deleted: 0 },
    events: { hidden: 0, deleted: 0 },
    movies: { hidden: 0, deleted: 0 },
    errors: [] as string[],
  };

  try {
    const expiredFilter = {
      isScheduled: true,
      visibleUntil: { $lte: now },
      isActive: true,
    };

    // Fetch minimal fields for all 3 collections in parallel
    const [expiredVideos, expiredEvents, expiredMovies] = await Promise.all([
      WatchVideo.find(expiredFilter).select('_id autoDeleteOnExpiry').lean(),
      Event.find(expiredFilter).select('_id autoDeleteOnExpiry').lean(),
      Movie.find(expiredFilter).select('_id autoDeleteOnExpiry').lean(),
    ]);

    const splitByAction = (docs: any[]) => {
      const toDelete: any[] = [];
      const toHide: any[] = [];
      for (const d of docs) {
        if (d.autoDeleteOnExpiry) toDelete.push(d._id);
        else toHide.push(d._id);
      }
      return { toDelete, toHide };
    };

    const vid = splitByAction(expiredVideos);
    const evt = splitByAction(expiredEvents);
    const mov = splitByAction(expiredMovies);

    await Promise.all([
      vid.toDelete.length
        ? WatchVideo.deleteMany({ _id: { $in: vid.toDelete } }).then((r) => {
            result.videos.deleted += r.deletedCount ?? vid.toDelete.length;
          })
        : Promise.resolve(),
      vid.toHide.length
        ? WatchVideo.updateMany(
            { _id: { $in: vid.toHide } },
            { $set: { isActive: false, status: 'archived' } },
          ).then((r) => {
            result.videos.hidden += r.modifiedCount ?? vid.toHide.length;
          })
        : Promise.resolve(),
      evt.toDelete.length
        ? Event.deleteMany({ _id: { $in: evt.toDelete } }).then((r) => {
            result.events.deleted += r.deletedCount ?? evt.toDelete.length;
          })
        : Promise.resolve(),
      evt.toHide.length
        ? Event.updateMany(
            { _id: { $in: evt.toHide } },
            { $set: { isActive: false, status: 'completed' } },
          ).then((r) => {
            result.events.hidden += r.modifiedCount ?? evt.toHide.length;
          })
        : Promise.resolve(),
      mov.toDelete.length
        ? Movie.deleteMany({ _id: { $in: mov.toDelete } }).then((r) => {
            result.movies.deleted += r.deletedCount ?? mov.toDelete.length;
          })
        : Promise.resolve(),
      mov.toHide.length
        ? Movie.updateMany(
            { _id: { $in: mov.toHide } },
            { $set: { isActive: false, status: 'released' } },
          ).then((r) => {
            result.movies.hidden += r.modifiedCount ?? mov.toHide.length;
          })
        : Promise.resolve(),
    ]);

    // Process expired episodes within series
    await processExpiredEpisodes(now, result);

  } catch (error: any) {
    result.errors.push(`General error: ${error.message}`);
  }

  return result;
};

/**
 * Process expired episodes within series
 */
const processExpiredEpisodes = async (
  now: Date,
  result: any
): Promise<void> => {
  try {
    const seriesWithEpisodes = await WatchVideo.find({
      videoType: 'series',
      isActive: true,
      'seasons.episodes.isScheduled': true,
    });

    for (const series of seriesWithEpisodes) {
      const seriesData = series as any;
      let hasChanges = false;

      if (seriesData.seasons) {
        for (const season of seriesData.seasons) {
          if (season.episodes) {
            for (let i = season.episodes.length - 1; i >= 0; i--) {
              const episode = season.episodes[i];
              if (episode.isScheduled && episode.visibleUntil && new Date(episode.visibleUntil) <= now) {
                if (episode.autoDeleteOnExpiry) {
                  season.episodes.splice(i, 1);
                  result.videos.deleted++;
                  hasChanges = true;
                } else {
                  episode.isActive = false;
                  result.videos.hidden++;
                  hasChanges = true;
                }
              }
            }
          }
        }
      }

      if (hasChanges) {
        seriesData.totalEpisodes = seriesData.seasons.reduce(
          (total: number, season: any) => total + (season.episodes?.length || 0),
          0
        );
        await series.save();
      }
    }
  } catch (error: any) {
    result.errors.push(`Episodes error: ${error.message}`);
  }
};

/**
 * Get upcoming expiring content (for admin dashboard)
 */
export const getUpcomingExpiringContent = async (daysAhead: number = 7): Promise<any> => {
  const now = new Date();
  const futureDate = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

  const filter = {
    isScheduled: true,
    isActive: true,
    visibleUntil: { $gte: now, $lte: futureDate },
  };

  const [videos, events, movies] = await Promise.all([
    WatchVideo.find(filter).select('title thumbnailUrl visibleUntil autoDeleteOnExpiry').lean(),
    Event.find(filter).select('title posterImage visibleUntil autoDeleteOnExpiry').lean(),
    Movie.find(filter).select('title posterUrl visibleUntil autoDeleteOnExpiry').lean(),
  ]);

  return { videos, events, movies };
};

let schedulerInterval: NodeJS.Timeout | null = null;

export const startVideoExpiryScheduler = (intervalMs: number = 60 * 60 * 1000): void => {
  if (schedulerInterval) return;

  console.log(`Starting content expiry scheduler (interval: ${intervalMs / 1000 / 60} minutes)`);

  processExpiredContent().then(r => console.log('Initial check:', r)).catch(e => console.error(e));

  schedulerInterval = setInterval(async () => {
    try {
      const result = await processExpiredContent();
      console.log('Scheduled check completed:', result);
    } catch (error) {
      console.error('Scheduled check failed:', error);
    }
  }, intervalMs);
};

export const stopVideoExpiryScheduler = (): void => {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
};

export default {
  processExpiredContent,
  getUpcomingExpiringContent,
  startVideoExpiryScheduler,
  stopVideoExpiryScheduler,
};
