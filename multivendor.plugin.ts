import { OnApplicationBootstrap } from '@nestjs/common';
import {
  Channel,
  ChannelService,
  configureDefaultOrderProcess,
  DefaultProductVariantPriceUpdateStrategy,
  EventBus,
  JobQueue,
  JobQueueService,
  LanguageCode,
  OrderStateTransitionEvent,
  PaymentMethod,
  PaymentMethodService,
  PluginCommonModule,
  RequestContextService,
  TransactionalConnection,
  VendurePlugin,
} from '@vendure/core';
import { shopApiExtensions } from './api/api-extensions';
import { MultivendorResolver } from './api/mv.resolver';
import { multivendorOrderProcess } from './config/mv-order-process';
import { MultivendorSellerStrategy } from './config/mv-order-seller-strategy';
import { multivendorShippingEligibilityChecker } from './config/mv-shipping-eligibility-checker';
import { MultivendorShippingLineAssignmentStrategy } from './config/mv-shipping-line-assignment-strategy';
import { CONNECTED_PAYMENT_METHOD_CODE } from './constants';
import { MultivendorService } from './service/mv.service';
import { StripeConnectService } from './payment/stripe-connect.service';
import { stripeConnectPaymentHandler } from './config/stripe-connect-payment-handler';
import { CaptchaService } from './security/captcha.service';
import { RateLimitRecord } from './security/rate-limit.entity';
import { RateLimitService } from './security/rate-limit.service';
@VendurePlugin({
  imports: [PluginCommonModule],
  entities: [RateLimitRecord],
  providers: [MultivendorService, StripeConnectService, CaptchaService, RateLimitService],
  shopApiExtensions: { schema: shopApiExtensions, resolvers: [MultivendorResolver] },
  compatibility: '^3.0.0',
  configuration: config => {
    if (!config.paymentOptions.paymentMethodHandlers.find(h => h.code === stripeConnectPaymentHandler.code)) {
      config.paymentOptions.paymentMethodHandlers.push(stripeConnectPaymentHandler);
    }
    // @ts-expect-error static options injected via .init
    const opts = (MultivendorPlugin as any).options ?? { platformFeePercent: 10, platformFeeSKU: 'FEE' };
    config.orderOptions.orderSellerStrategy = new MultivendorSellerStrategy(opts);
    config.orderOptions.process = [ configureDefaultOrderProcess({ checkFulfillmentStates: false }), multivendorOrderProcess ];
    config.catalogOptions.productVariantPriceUpdateStrategy = new DefaultProductVariantPriceUpdateStrategy({ syncPricesAcrossChannels: true });
    config.shippingOptions.shippingEligibilityCheckers.push(multivendorShippingEligibilityChecker);
    config.shippingOptions.shippingLineAssignmentStrategy = new MultivendorShippingLineAssignmentStrategy();
    return config;
  },
})
export class MultivendorPlugin implements OnApplicationBootstrap {
  static options: { platformFeePercent: number; platformFeeSKU: string };
  private notificationQueue!: JobQueue<{ orderId: string }>;
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly channelService: ChannelService,
    private readonly paymentMethodService: PaymentMethodService,
    private readonly requestContextService: RequestContextService,
    private readonly jobQueueService: JobQueueService,
    private readonly eventBus: EventBus,
  ) {}
  static init(options: { platformFeePercent: number; platformFeeSKU: string }) {
    (MultivendorPlugin as any).options = options;
    return MultivendorPlugin;
  }
  async onApplicationBootstrap() {
    await this.ensureConnectedPaymentMethodExists();
    await this.setupNotificationQueue();
    this.eventBus.ofType(OrderStateTransitionEvent).subscribe(event => {
      if (event.toState === 'PaymentSettled') { this.notificationQueue.add({ orderId: event.order.id }); }
    });
  }
  private async setupNotificationQueue() {
    this.notificationQueue = await this.jobQueueService.createQueue({
      name: 'vendor-notifications',
      process: async job => {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const { Order } = await import('@vendure/core');
        const order = await this.connection.getEntityOrThrow(ctx, Order, job.data.orderId, { relations: ['channels', 'customer', 'customer.user'] });
        void order; // TODO: send emails/notifications to vendors
      },
    });
  }
  private async ensureConnectedPaymentMethodExists() {
    const ctx = await this.requestContextService.create({ apiType: 'admin' });
    const existing = await this.paymentMethodService.findOneByCode(ctx, CONNECTED_PAYMENT_METHOD_CODE);
    if (!existing || (existing as any).__typename === 'ErrorResult') {
      const created = await this.paymentMethodService.create(ctx, {
        code: CONNECTED_PAYMENT_METHOD_CODE,
        enabled: true,
        handler: { code: CONNECTED_PAYMENT_METHOD_CODE, arguments: [] },
        translations: [{ languageCode: LanguageCode.en, name: 'Connected Payments' }],
      });
      const channels = await this.connection.getRepository(ctx, Channel).find();
      await this.channelService.assignToChannels(ctx, PaymentMethod, (created as any).id ?? (created as any).paymentMethod?.id, channels.map(c => c.id));
    }
  }
}
