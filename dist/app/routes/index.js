"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_routes_1 = require("../modules/auth/auth.routes");
const category_routes_1 = require("../modules/category/category.routes");
const banner_routes_1 = require("../modules/banner/banner.routes");
const contract_routes_1 = require("../modules/contact/contract.routes");
const savecard_routes_1 = require("../modules/savecard/savecard.routes");
const faq_routes_1 = require("../modules/faq/faq.routes");
const privacy_policy_routes_1 = require("../modules/privacy-policy/privacy-policy.routes");
const terms_condition_routes_1 = require("../modules/terms-condition/terms-condition.routes");
const cancellation_refund_routes_1 = require("../modules/cancellation-refund/cancellation-refund.routes");
const partner_terms_routes_1 = require("../modules/partner-terms/partner-terms.routes");
const about_us_routes_1 = require("../modules/about-us/about-us.routes");
const contact_us_routes_1 = require("../modules/contact-us/contact-us.routes");
const help_support_routes_1 = require("../modules/help-support/help-support.routes");
const blog_routes_1 = require("../modules/blog/blog.routes");
const upload_routes_1 = require("../modules/upload/upload.routes");
const events_routes_1 = require("../modules/events/events.routes");
const event_category_routes_1 = require("../modules/event-category/event-category.routes");
const movies_routes_1 = require("../modules/movies/movies.routes");
const booking_routes_1 = require("../modules/booking/booking.routes");
const onboarding_routes_1 = require("../modules/onboarding/onboarding.routes");
const inquiry_routes_1 = require("../modules/inquiry/inquiry.routes");
const advertise_routes_1 = require("../modules/advertise/advertise.routes");
const help_center_routes_1 = require("../modules/help-center/help-center.routes");
const general_settings_routes_1 = require("../modules/general-settings/general-settings.routes");
const subscription_plan_routes_1 = require("../modules/subscription-plan/subscription-plan.routes");
const vendor_routes_1 = require("../modules/vendor/vendor.routes");
const watch_videos_routes_1 = __importDefault(require("../modules/watch-videos/watch-videos.routes"));
const cloudflare_stream_routes_1 = require("../modules/cloudflare-stream/cloudflare-stream.routes");
const wallet_routes_1 = __importDefault(require("../modules/wallet/wallet.routes"));
const notifications_routes_1 = __importDefault(require("../modules/notifications/notifications.routes"));
const section_settings_routes_1 = __importDefault(require("../modules/section-settings/section-settings.routes"));
const ccavenue_payment_routes_1 = __importDefault(require("../modules/payment/ccavenue-payment.routes"));
const iap_payment_routes_1 = __importDefault(require("../modules/payment/iap-payment.routes"));
const watchlist_routes_1 = __importDefault(require("../modules/watchlist/watchlist.routes"));
const dashboard_routes_1 = __importDefault(require("../modules/dashboard/dashboard.routes"));
const homepage_category_routes_1 = require("../modules/homepage-category/homepage-category.routes");
const event_participation_type_routes_1 = require("../modules/event-participation-type/event-participation-type.routes");
const event_type_routes_1 = require("../modules/event-type/event-type.routes");
const feedback_routes_1 = require("../modules/feedback/feedback.routes");
const popularLanguage_routes_1 = require("../modules/popularLanguages/popularLanguage.routes");
const popularGeners_routes_1 = require("../modules/popular-geners/popularGeners.routes");
const reaction_route_1 = require("../modules/reaction/reaction.route");
const cache_1 = require("../middlewares/cache");
const router = (0, express_1.Router)();
const moduleRoutes = [
    {
        path: "/auth",
        route: auth_routes_1.authRouter,
    },
    {
        path: "/categories",
        route: category_routes_1.categoryRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["categories"] }),
    },
    {
        path: "/contracts",
        route: contract_routes_1.contractRouter,
    },
    {
        path: "/banners",
        route: banner_routes_1.bannerRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["banners"] }),
    },
    {
        path: "/advertisements",
        route: advertise_routes_1.advertiseRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["advertisements"] }),
    },
    {
        path: "/help-center",
        route: help_center_routes_1.helpCenterRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["help-center"] }),
    },
    {
        path: "/general-settings",
        route: general_settings_routes_1.generalSettingsRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["general-settings"] }),
    },
    {
        path: "/onboarding",
        route: onboarding_routes_1.onboardingRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["onboarding"] }),
    },
    {
        path: "/inquiries",
        route: inquiry_routes_1.inquiryRouter,
    },
    {
        path: "/save-cards",
        route: savecard_routes_1.saveCardRouter,
    },
    {
        path: "/feedback",
        route: feedback_routes_1.feedbackRouter,
    },
    {
        path: "/faqs",
        route: faq_routes_1.faqRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["faqs"] }),
    },
    {
        path: "/privacy-policy",
        route: privacy_policy_routes_1.privacyPolicyRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 120, tags: ["privacy-policy"] }),
    },
    {
        path: "/terms-condition",
        route: terms_condition_routes_1.TermsConditionRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 120, tags: ["terms-condition"] }),
    },
    {
        path: "/cancellation-refund",
        route: cancellation_refund_routes_1.CancellationRefundRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 120, tags: ["cancellation-refund"] }),
    },
    {
        path: "/partner-terms",
        route: partner_terms_routes_1.PartnerTermsRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 120, tags: ["partner-terms"] }),
    },
    {
        path: "/about-us",
        route: about_us_routes_1.AboutUsRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 120, tags: ["about-us"] }),
    },
    {
        path: "/contact-us",
        route: contact_us_routes_1.ContactUsRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 120, tags: ["contact-us"] }),
    },
    {
        path: "/help-support",
        route: help_support_routes_1.helpSupportRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 120, tags: ["help-support"] }),
    },
    {
        path: "/blogs",
        route: blog_routes_1.blogRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["blogs"] }),
    },
    {
        path: "/upload",
        route: upload_routes_1.uploadRouter,
    },
    {
        path: "/events",
        route: events_routes_1.eventRouter,
        middleware: (0, cache_1.invalidateOnWrite)({
            tags: ["events"],
            invalidateDashboard: true,
        }),
    },
    {
        path: "/event-categories",
        route: event_category_routes_1.eventCategoryRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["event-categories"] }, { tags: ["event-categories", "events"] }),
    },
    {
        path: "/movies",
        route: movies_routes_1.movieRouter,
        middleware: (0, cache_1.invalidateOnWrite)({
            tags: ["movies"],
            refModels: ["MovieCategory"],
            invalidateDashboard: true,
        }),
    },
    {
        path: "/booking",
        route: booking_routes_1.bookingRouter,
    },
    {
        path: "/subscription-plans",
        route: subscription_plan_routes_1.subscriptionPlanRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["subscription-plans"] }),
    },
    {
        path: "/vendors",
        route: vendor_routes_1.vendorRouter,
        middleware: (0, cache_1.invalidateOnWrite)({
            tags: ["movies", "events", "watch-videos"],
            invalidateDashboard: true,
        }),
    },
    {
        path: "/watch-videos",
        route: watch_videos_routes_1.default,
        middleware: (0, cache_1.invalidateOnWrite)({
            tags: ["watch-videos"],
            refModels: ["WatchVideoCategory"],
            invalidateDashboard: true,
        }),
    },
    {
        path: "/cloudflare-stream",
        route: cloudflare_stream_routes_1.cloudflareStreamRouter,
    },
    {
        path: "/wallet",
        route: wallet_routes_1.default,
        middleware: (0, cache_1.invalidateOnWrite)({
            tags: [],
            invalidateDashboard: true,
        }),
    },
    {
        path: "/notifications",
        route: notifications_routes_1.default,
    },
    {
        path: "/section-settings",
        route: section_settings_routes_1.default,
        middleware: (0, cache_1.invalidateOnWrite)({
            tags: ["section-settings", "movies", "events", "watch-videos"],
            refModels: ["SectionDivider", "SectionTitle"],
        }),
    },
    {
        path: "/payment/ccavenue",
        route: ccavenue_payment_routes_1.default,
        middleware: (0, cache_1.invalidateOnWrite)({
            tags: ["events", "watch-videos"],
            invalidateDashboard: true,
        }),
    },
    {
        path: "/payments",
        route: iap_payment_routes_1.default,
        middleware: (0, cache_1.invalidateOnWrite)({
            tags: ["events", "watch-videos"],
            invalidateDashboard: true,
        }),
    },
    {
        path: "/watchlist",
        route: watchlist_routes_1.default,
    },
    {
        path: "/dashboard",
        route: dashboard_routes_1.default,
    },
    {
        path: "/homepage-categories",
        route: homepage_category_routes_1.homepageCategoryRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["homepage-categories"] }),
    },
    {
        path: "/event-participation-types",
        route: event_participation_type_routes_1.eventParticipationTypeRouter,
        middleware: (0, cache_1.invalidateOnWrite)({
            tags: ["event-participation-types", "events"],
        }),
    },
    {
        path: "/event-types",
        route: event_type_routes_1.eventTypeRouter,
        middleware: (0, cache_1.invalidateOnWrite)({
            tags: ["event-types", "events"],
        }),
    },
    {
        path: "/popular-languages",
        route: popularLanguage_routes_1.popularLanguageRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["popular-languages"] }, {
            tags: ["popular-languages", "movies", "watch-videos"],
            refModels: ["PopularLanguage"],
        }),
    },
    {
        path: "/popular-geners",
        route: popularGeners_routes_1.popularGenersRouter,
        middleware: (0, cache_1.cachePublicRouter)({ ttlSec: 60, tags: ["popular-geners"] }, {
            tags: ["popular-geners", "movies", "watch-videos"],
            refModels: ["PopularGeners"],
        }),
    },
    {
        path: "/reactions",
        route: reaction_route_1.reactionRouter,
    },
];
moduleRoutes.forEach(({ path, route, middleware }) => {
    if (middleware) {
        router.use(path, middleware, route);
    }
    else {
        router.use(path, route);
    }
});
exports.default = router;
