"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.AboutUs = void 0;
const mongoose_1 = __importStar(require("mongoose"));
const text = (value) => ({ type: String, trim: true, default: value });
const link = (label, url) => ({
    label: text(label),
    url: text(url),
});
const StatSchema = new mongoose_1.Schema({ value: String, label: String }, { _id: false });
const CardSchema = new mongoose_1.Schema({ icon: String, title: String, description: String }, { _id: false });
const card = (icon, title, description) => ({
    icon,
    title,
    description,
});
const AboutUsSchema = new mongoose_1.Schema({
    hero: {
        badge: text("About Movie Mart"),
        title: text("Where stories find"),
        highlight: text("their audience"),
        description: text("Movie Mart is a home for creators, producers and event organisers to trade films, sell tickets and stream content, all on one trusted platform."),
        primaryButton: link("Become a Vendor", "/become-vendor"),
        secondaryButton: link("Explore Movies", "/movies"),
    },
    stats: {
        type: [StatSchema],
        default: () => [
            { value: "10K+", label: "Titles listed" },
            { value: "500+", label: "Verified vendors" },
            { value: "1M+", label: "Tickets sold" },
            { value: "50+", label: "Cities covered" },
        ],
    },
    services: {
        badge: text("What we do"),
        title: text("Three ways to earn on Movie Mart"),
        subtitle: text("Pick one or combine them all. Each service is built to help you monetise your work."),
        items: {
            type: [CardSchema],
            default: () => [
                card("film", "Film Trade", "Sell, license and trade movies, web series and short films with verified buyers across India and abroad."),
                card("ticket", "Events & Ticketing", "Host concerts, shows, plays and workshops. Easy ticketing, post-event payouts and refund protection."),
                card("play", "Movie Watch", "Stream your content and let viewers rent or buy it directly, while you keep full ownership."),
            ],
        },
    },
    mission: {
        badge: text("Our mission"),
        title: text("Making entertainment fair for everyone who creates it"),
        description: text("Independent filmmakers and organisers often struggle to reach buyers and audiences. We bring discovery, payments and distribution together, so creators can focus on the work and get paid for it."),
        note: text("Built with creators, for creators."),
        values: {
            type: [CardSchema],
            default: () => [
                card("shield", "Trust first", "Verified vendors and secure payments on every deal."),
                card("money", "Fair earnings", "Transparent fees with no hidden charges."),
                card("globe", "Global reach", "Connect with audiences and buyers worldwide."),
                card("bolt", "Built for speed", "Quick onboarding so you can start earning sooner."),
            ],
        },
    },
    cta: {
        title: text("Ready to start earning?"),
        subtitle: text("Join Movie Mart as a vendor in a few simple steps."),
        button: link("Get Started", "/become-vendor"),
    },
}, {
    timestamps: true,
    toJSON: {
        transform: function (_doc, ret) {
            const options = { timeZone: "Asia/Kolkata" };
            ret.createdAt = new Date(ret.createdAt).toLocaleString("en-IN", options);
            ret.updatedAt = new Date(ret.updatedAt).toLocaleString("en-IN", options);
            return ret;
        },
    },
});
exports.AboutUs = mongoose_1.default.model("AboutUs", AboutUsSchema);
