import { Router, RequestHandler } from "express";
import { authRouter } from "../modules/auth/auth.routes";
import { categoryRouter } from "../modules/category/category.routes";
import { bannerRouter } from "../modules/banner/banner.routes";
import { contractRouter } from "../modules/contact/contract.routes";
import { saveCardRouter } from "../modules/savecard/savecard.routes";
import { faqRouter } from "../modules/faq/faq.routes";
import { privacyPolicyRouter } from "../modules/privacy-policy/privacy-policy.routes";
import { TermsConditionRouter } from "../modules/terms-condition/terms-condition.routes";
import { CancellationRefundRouter } from "../modules/cancellation-refund/cancellation-refund.routes";
import { PartnerTermsRouter } from "../modules/partner-terms/partner-terms.routes";
import { AboutUsRouter } from "../modules/about-us/about-us.routes";
import { ContactUsRouter } from "../modules/contact-us/contact-us.routes";
import { helpSupportRouter } from "../modules/help-support/help-support.routes";
import { blogRouter } from "../modules/blog/blog.routes";
import { uploadRouter } from "../modules/upload/upload.routes";
import { eventRouter } from "../modules/events/events.routes";
import { eventCategoryRouter } from "../modules/event-category/event-category.routes";
import { movieRouter } from "../modules/movies/movies.routes";
import { bookingRouter } from "../modules/booking/booking.routes";
import { onboardingRouter } from "../modules/onboarding/onboarding.routes";
import { inquiryRouter } from "../modules/inquiry/inquiry.routes";
import { advertiseRouter } from "../modules/advertise/advertise.routes";
import { helpCenterRouter } from "../modules/help-center/help-center.routes";
import { generalSettingsRouter } from "../modules/general-settings/general-settings.routes";
import { subscriptionPlanRouter } from "../modules/subscription-plan/subscription-plan.routes";
import { vendorRouter } from "../modules/vendor/vendor.routes";
import watchVideosRouter from "../modules/watch-videos/watch-videos.routes";
import { cloudflareStreamRouter } from "../modules/cloudflare-stream/cloudflare-stream.routes";
import walletRouter from "../modules/wallet/wallet.routes";
import notificationRouter from "../modules/notifications/notifications.routes";
import sectionSettingsRouter from "../modules/section-settings/section-settings.routes";
import ccavenuePaymentRouter from "../modules/payment/ccavenue-payment.routes";
import iapPaymentRouter from "../modules/payment/iap-payment.routes";
import watchlistRouter from "../modules/watchlist/watchlist.routes";
import dashboardRouter from "../modules/dashboard/dashboard.routes";
import { homepageCategoryRouter } from "../modules/homepage-category/homepage-category.routes";
import { eventParticipationTypeRouter } from "../modules/event-participation-type/event-participation-type.routes";
import { eventTypeRouter } from "../modules/event-type/event-type.routes";
import { feedbackRouter } from "../modules/feedback/feedback.routes";
import { popularLanguageRouter } from "../modules/popularLanguages/popularLanguage.routes";
import { popularGenersRouter } from "../modules/popular-geners/popularGeners.routes";
import { reactionRouter } from "../modules/reaction/reaction.route";
import { cachePublicRouter, invalidateOnWrite } from "../middlewares/cache";

const router = Router();

interface ModuleRoute {
  path: string;
  route: Router;
  middleware?: RequestHandler;
}

const moduleRoutes: ModuleRoute[] = [
  {
    path: "/auth",
    route: authRouter,
  },
  {
    path: "/categories",
    route: categoryRouter,
    middleware: cachePublicRouter({ ttlSec: 60, tags: ["categories"] }),
  },
  {
    path: "/contracts",
    route: contractRouter,
  },
  {
    path: "/banners",
    route: bannerRouter,
    middleware: cachePublicRouter({ ttlSec: 60, tags: ["banners"] }),
  },
  {
    path: "/advertisements",
    route: advertiseRouter,
    middleware: cachePublicRouter({ ttlSec: 60, tags: ["advertisements"] }),
  },
  {
    path: "/help-center",
    route: helpCenterRouter,
    middleware: cachePublicRouter({ ttlSec: 60, tags: ["help-center"] }),
  },
  {
    path: "/general-settings",
    route: generalSettingsRouter,
    middleware: cachePublicRouter({ ttlSec: 60, tags: ["general-settings"] }),
  },
  {
    path: "/onboarding",
    route: onboardingRouter,
    middleware: cachePublicRouter({ ttlSec: 60, tags: ["onboarding"] }),
  },
  {
    path: "/inquiries",
    route: inquiryRouter,
  },
  {
    path: "/save-cards",
    route: saveCardRouter,
  },
  {
    path: "/feedback",
    route: feedbackRouter,
  },
  {
    path: "/faqs",
    route: faqRouter,
    middleware: cachePublicRouter({ ttlSec: 60, tags: ["faqs"] }),
  },
  {
    path: "/privacy-policy",
    route: privacyPolicyRouter,
    middleware: cachePublicRouter({ ttlSec: 120, tags: ["privacy-policy"] }),
  },
  {
    path: "/terms-condition",
    route: TermsConditionRouter,
    middleware: cachePublicRouter({ ttlSec: 120, tags: ["terms-condition"] }),
  },
  {
    path: "/cancellation-refund",
    route: CancellationRefundRouter,
    middleware: cachePublicRouter({ ttlSec: 120, tags: ["cancellation-refund"] }),
  },
  {
    path: "/partner-terms",
    route: PartnerTermsRouter,
    middleware: cachePublicRouter({ ttlSec: 120, tags: ["partner-terms"] }),
  },
  {
    path: "/about-us",
    route: AboutUsRouter,
    middleware: cachePublicRouter({ ttlSec: 120, tags: ["about-us"] }),
  },
  {
    path: "/contact-us",
    route: ContactUsRouter,
    middleware: cachePublicRouter({ ttlSec: 120, tags: ["contact-us"] }),
  },
  {
    path: "/help-support",
    route: helpSupportRouter,
    middleware: cachePublicRouter({ ttlSec: 120, tags: ["help-support"] }),
  },
  {
    path: "/blogs",
    route: blogRouter,
    middleware: cachePublicRouter({ ttlSec: 60, tags: ["blogs"] }),
  },
  {
    path: "/upload",
    route: uploadRouter,
  },
  {
    path: "/events",
    route: eventRouter,
    middleware: invalidateOnWrite({
      tags: ["events"],
      invalidateDashboard: true,
    }),
  },
  {
    path: "/event-categories",
    route: eventCategoryRouter,
    middleware: cachePublicRouter(
      { ttlSec: 60, tags: ["event-categories"] },
      { tags: ["event-categories", "events"] },
    ),
  },
  {
    path: "/movies",
    route: movieRouter,
    middleware: invalidateOnWrite({
      tags: ["movies"],
      refModels: ["MovieCategory"],
      invalidateDashboard: true,
    }),
  },
  {
    path: "/booking",
    route: bookingRouter,
  },
  {
    path: "/subscription-plans",
    route: subscriptionPlanRouter,
    middleware: cachePublicRouter({ ttlSec: 60, tags: ["subscription-plans"] }),
  },
  {
    path: "/vendors",
    route: vendorRouter,
    middleware: invalidateOnWrite({
      tags: ["movies", "events", "watch-videos"],
      invalidateDashboard: true,
    }),
  },
  {
    path: "/watch-videos",
    route: watchVideosRouter,
    middleware: invalidateOnWrite({
      tags: ["watch-videos"],
      refModels: ["WatchVideoCategory"],
      invalidateDashboard: true,
    }),
  },
  {
    path: "/cloudflare-stream",
    route: cloudflareStreamRouter,
  },
  {
    path: "/wallet",
    route: walletRouter,
    middleware: invalidateOnWrite({
      tags: [],
      invalidateDashboard: true,
    }),
  },
  {
    path: "/notifications",
    route: notificationRouter,
  },
  {
    path: "/section-settings",
    route: sectionSettingsRouter,
    middleware: invalidateOnWrite({
      tags: ["section-settings", "movies", "events", "watch-videos"],
      refModels: ["SectionDivider", "SectionTitle"],
    }),
  },
  {
    path: "/payment/ccavenue",
    route: ccavenuePaymentRouter,
    middleware: invalidateOnWrite({
      tags: ["events", "watch-videos"],
      invalidateDashboard: true,
    }),
  },
  {
    path: "/payments",
    route: iapPaymentRouter,
    middleware: invalidateOnWrite({
      tags: ["events", "watch-videos"],
      invalidateDashboard: true,
    }),
  },
  {
    path: "/watchlist",
    route: watchlistRouter,
  },
  {
    path: "/dashboard",
    route: dashboardRouter,
  },
  {
    path: "/homepage-categories",
    route: homepageCategoryRouter,
    middleware: cachePublicRouter({ ttlSec: 60, tags: ["homepage-categories"] }),
  },
  {
    path: "/event-participation-types",
    route: eventParticipationTypeRouter,
    middleware: invalidateOnWrite({
      tags: ["event-participation-types", "events"],
    }),
  },
  {
    path: "/event-types",
    route: eventTypeRouter,
    middleware: invalidateOnWrite({
      tags: ["event-types", "events"],
    }),
  },
  {
    path: "/popular-languages",
    route: popularLanguageRouter,
    middleware: cachePublicRouter(
      { ttlSec: 60, tags: ["popular-languages"] },
      {
        tags: ["popular-languages", "movies", "watch-videos"],
        refModels: ["PopularLanguage"],
      },
    ),
  },
  {
    path: "/popular-geners",
    route: popularGenersRouter,
    middleware: cachePublicRouter(
      { ttlSec: 60, tags: ["popular-geners"] },
      {
        tags: ["popular-geners", "movies", "watch-videos"],
        refModels: ["PopularGeners"],
      },
    ),
  },
  {
    path: "/reactions",
    route: reactionRouter,
  },
];

moduleRoutes.forEach(({ path, route, middleware }) => {
  if (middleware) {
    router.use(path, middleware, route);
  } else {
    router.use(path, route);
  }
});

export default router;
