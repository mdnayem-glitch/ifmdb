"use strict";
/**
 * Video Expiry Scheduler
 *
 * Handles automatic deletion/hiding of expired videos and episodes
 * Runs periodically to check for expired content and process them
 */
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stopVideoExpiryScheduler = exports.startVideoExpiryScheduler = exports.getUpcomingExpiringContent = exports.processExpiredContent = void 0;
const watch_videos_model_1 = require("../modules/watch-videos/watch-videos.model");
const events_model_1 = __importDefault(require("../modules/events/events.model"));
const movies_model_1 = __importDefault(require("../modules/movies/movies.model"));
/**
 * Process expired content (Videos, Events, Trade Movies)
 * - Hides content that has passed their visibleUntil date
 * - Deletes content with autoDeleteOnExpiry flag set to true
 */
const processExpiredContent = () => __awaiter(void 0, void 0, void 0, function* () {
    const now = new Date();
    const result = {
        videos: { hidden: 0, deleted: 0 },
        events: { hidden: 0, deleted: 0 },
        movies: { hidden: 0, deleted: 0 },
        errors: [],
    };
    try {
        const expiredFilter = {
            isScheduled: true,
            visibleUntil: { $lte: now },
            isActive: true,
        };
        // Fetch minimal fields for all 3 collections in parallel
        const [expiredVideos, expiredEvents, expiredMovies] = yield Promise.all([
            watch_videos_model_1.WatchVideo.find(expiredFilter).select('_id autoDeleteOnExpiry').lean(),
            events_model_1.default.find(expiredFilter).select('_id autoDeleteOnExpiry').lean(),
            movies_model_1.default.find(expiredFilter).select('_id autoDeleteOnExpiry').lean(),
        ]);
        const splitByAction = (docs) => {
            const toDelete = [];
            const toHide = [];
            for (const d of docs) {
                if (d.autoDeleteOnExpiry)
                    toDelete.push(d._id);
                else
                    toHide.push(d._id);
            }
            return { toDelete, toHide };
        };
        const vid = splitByAction(expiredVideos);
        const evt = splitByAction(expiredEvents);
        const mov = splitByAction(expiredMovies);
        yield Promise.all([
            vid.toDelete.length
                ? watch_videos_model_1.WatchVideo.deleteMany({ _id: { $in: vid.toDelete } }).then((r) => {
                    var _a;
                    result.videos.deleted += (_a = r.deletedCount) !== null && _a !== void 0 ? _a : vid.toDelete.length;
                })
                : Promise.resolve(),
            vid.toHide.length
                ? watch_videos_model_1.WatchVideo.updateMany({ _id: { $in: vid.toHide } }, { $set: { isActive: false, status: 'archived' } }).then((r) => {
                    var _a;
                    result.videos.hidden += (_a = r.modifiedCount) !== null && _a !== void 0 ? _a : vid.toHide.length;
                })
                : Promise.resolve(),
            evt.toDelete.length
                ? events_model_1.default.deleteMany({ _id: { $in: evt.toDelete } }).then((r) => {
                    var _a;
                    result.events.deleted += (_a = r.deletedCount) !== null && _a !== void 0 ? _a : evt.toDelete.length;
                })
                : Promise.resolve(),
            evt.toHide.length
                ? events_model_1.default.updateMany({ _id: { $in: evt.toHide } }, { $set: { isActive: false, status: 'completed' } }).then((r) => {
                    var _a;
                    result.events.hidden += (_a = r.modifiedCount) !== null && _a !== void 0 ? _a : evt.toHide.length;
                })
                : Promise.resolve(),
            mov.toDelete.length
                ? movies_model_1.default.deleteMany({ _id: { $in: mov.toDelete } }).then((r) => {
                    var _a;
                    result.movies.deleted += (_a = r.deletedCount) !== null && _a !== void 0 ? _a : mov.toDelete.length;
                })
                : Promise.resolve(),
            mov.toHide.length
                ? movies_model_1.default.updateMany({ _id: { $in: mov.toHide } }, { $set: { isActive: false, status: 'released' } }).then((r) => {
                    var _a;
                    result.movies.hidden += (_a = r.modifiedCount) !== null && _a !== void 0 ? _a : mov.toHide.length;
                })
                : Promise.resolve(),
        ]);
        // Process expired episodes within series
        yield processExpiredEpisodes(now, result);
    }
    catch (error) {
        result.errors.push(`General error: ${error.message}`);
    }
    return result;
});
exports.processExpiredContent = processExpiredContent;
/**
 * Process expired episodes within series
 */
const processExpiredEpisodes = (now, result) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const seriesWithEpisodes = yield watch_videos_model_1.WatchVideo.find({
            videoType: 'series',
            isActive: true,
            'seasons.episodes.isScheduled': true,
        });
        for (const series of seriesWithEpisodes) {
            const seriesData = series;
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
                                }
                                else {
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
                seriesData.totalEpisodes = seriesData.seasons.reduce((total, season) => { var _a; return total + (((_a = season.episodes) === null || _a === void 0 ? void 0 : _a.length) || 0); }, 0);
                yield series.save();
            }
        }
    }
    catch (error) {
        result.errors.push(`Episodes error: ${error.message}`);
    }
});
/**
 * Get upcoming expiring content (for admin dashboard)
 */
const getUpcomingExpiringContent = (...args_1) => __awaiter(void 0, [...args_1], void 0, function* (daysAhead = 7) {
    const now = new Date();
    const futureDate = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
    const filter = {
        isScheduled: true,
        isActive: true,
        visibleUntil: { $gte: now, $lte: futureDate },
    };
    const [videos, events, movies] = yield Promise.all([
        watch_videos_model_1.WatchVideo.find(filter).select('title thumbnailUrl visibleUntil autoDeleteOnExpiry').lean(),
        events_model_1.default.find(filter).select('title posterImage visibleUntil autoDeleteOnExpiry').lean(),
        movies_model_1.default.find(filter).select('title posterUrl visibleUntil autoDeleteOnExpiry').lean(),
    ]);
    return { videos, events, movies };
});
exports.getUpcomingExpiringContent = getUpcomingExpiringContent;
let schedulerInterval = null;
const startVideoExpiryScheduler = (intervalMs = 60 * 60 * 1000) => {
    if (schedulerInterval)
        return;
    console.log(`Starting content expiry scheduler (interval: ${intervalMs / 1000 / 60} minutes)`);
    (0, exports.processExpiredContent)().then(r => console.log('Initial check:', r)).catch(e => console.error(e));
    schedulerInterval = setInterval(() => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const result = yield (0, exports.processExpiredContent)();
            console.log('Scheduled check completed:', result);
        }
        catch (error) {
            console.error('Scheduled check failed:', error);
        }
    }), intervalMs);
};
exports.startVideoExpiryScheduler = startVideoExpiryScheduler;
const stopVideoExpiryScheduler = () => {
    if (schedulerInterval) {
        clearInterval(schedulerInterval);
        schedulerInterval = null;
    }
};
exports.stopVideoExpiryScheduler = stopVideoExpiryScheduler;
exports.default = {
    processExpiredContent: exports.processExpiredContent,
    getUpcomingExpiringContent: exports.getUpcomingExpiringContent,
    startVideoExpiryScheduler: exports.startVideoExpiryScheduler,
    stopVideoExpiryScheduler: exports.stopVideoExpiryScheduler,
};
