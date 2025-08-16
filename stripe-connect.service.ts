import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';
@Injectable()
export class StripeConnectService {
  private stripe: Stripe;
  constructor() {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) { throw new Error('STRIPE_SECRET_KEY is required'); }
    this.stripe = new Stripe(key, { apiVersion: '2023-10-16' });
  }
  async createPlatformPayment(amount: number, currency: string, metadata?: Record<string, string>) {
    return this.stripe.paymentIntents.create({
      amount, currency, payment_method_types: ['card'], capture_method: 'automatic', confirm: true, metadata,
      payment_method: (metadata as any)?.paymentMethodId,
    });
  }
  async transferToSeller(amount: number, currency: string, destinationAccountId: string, transferGroup: string, metadata?: Record<string, string>) {
    return this.stripe.transfers.create({ amount, currency, destination: destinationAccountId, transfer_group: transferGroup, metadata });
  }
}
