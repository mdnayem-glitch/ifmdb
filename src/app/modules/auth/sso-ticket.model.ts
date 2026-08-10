import mongoose, { Document, Schema } from 'mongoose';

/**
 * A one-time, short-lived handoff ticket used to sign an already-authenticated
 * mobile user into the web panel without asking for credentials again.
 *
 * Only the SHA-256 hash of the ticket is persisted, so a database leak cannot
 * be replayed into a panel session.
 */
export interface ISsoTicket extends Document {
  tokenHash: string;
  user: mongoose.Types.ObjectId;
  expiresAt: Date;
  usedAt?: Date;
  createdIp?: string;
}

const ssoTicketSchema: Schema = new Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    // Set the moment the ticket is redeemed. A ticket with usedAt is dead.
    usedAt: { type: Date, default: null },
    createdIp: { type: String },
  },
  { timestamps: true }
);

// Mongo's TTL monitor reaps expired/consumed tickets, so the collection stays small.
ssoTicketSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SsoTicket = mongoose.model<ISsoTicket>('SsoTicket', ssoTicketSchema);
