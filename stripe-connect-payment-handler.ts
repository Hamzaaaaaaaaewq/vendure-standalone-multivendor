import { LanguageCode, Logger, createPaymentMethodHandler, Injector } from '@vendure/core';
import { StripeConnectService } from '../payment/stripe-connect.service';
let stripeSvc: StripeConnectService;
export const stripeConnectPaymentHandler = createPaymentMethodHandler({
  code: 'connected-payment-method',
  description: [{ languageCode: LanguageCode.en, value: 'Stripe Connect Payment' }],
  args: {},
  init: (injector: Injector) => { stripeSvc = injector.get(StripeConnectService); },
  createPayment: async ({ ctx, order, amount, metadata }) => {
    try {
      if (!metadata?.connectedAccountId) {
        if (!metadata?.paymentMethodId) {
          return { amount, state: 'Declined', errorMessage: 'paymentMethodId is required for initial platform charge' };
        }
        const intent = await stripeSvc.createPlatformPayment(amount, order.currencyCode, { orderCode: order.code, paymentMethodId: String(metadata.paymentMethodId) });
        if (intent.status === 'succeeded') {
          return { amount: intent.amount_received ?? intent.amount, state: 'Settled', transactionId: intent.id };
        }
        return { amount, state: 'Declined', errorMessage: intent.last_payment_error?.message ?? 'Payment not successful' };
      }
      const transfer = await stripeSvc.transferToSeller(amount, order.currencyCode, String(metadata.connectedAccountId), metadata.transfer_group ?? order.code, { orderCode: order.code });
      Logger.info(`Transfer ${transfer.id} -> ${metadata.connectedAccountId} (${amount} ${order.currencyCode})`, 'StripeConnect');
      return { amount, state: 'Settled', transactionId: transfer.id };
    } catch (e: any) {
      Logger.error(`Stripe error: ${e?.message ?? e}`, 'StripeConnect');
      return { amount, state: 'Error', errorMessage: e?.message ?? 'Payment error' };
    }
  },
  settlePayment: async () => ({ success: true }),
});
