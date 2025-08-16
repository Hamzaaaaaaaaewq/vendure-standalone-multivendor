import {
  ChannelService,
  EntityHydrator,
  ID,
  Injector,
  InternalServerError,
  isGraphQlErrorResult,
  Order,
  OrderLine,
  OrderSellerStrategy,
  OrderService,
  PaymentMethod,
  PaymentMethodService,
  RequestContext,
  TransactionalConnection,
  idsAreEqual,
} from '@vendure/core';
import { CONNECTED_PAYMENT_METHOD_CODE } from '../constants';
import type { MultivendorPluginOptions } from '../types';
export class MultivendorSellerStrategy implements OrderSellerStrategy {
  private connection!: TransactionalConnection;
  private orderService!: OrderService;
  private paymentMethodService!: PaymentMethodService;
  private channelService!: ChannelService;
  private entityHydrator!: EntityHydrator;
  constructor(private readonly options: MultivendorPluginOptions) {}
  init(injector: Injector) {
    this.connection = injector.get(TransactionalConnection);
    this.orderService = injector.get(OrderService);
    this.paymentMethodService = injector.get(PaymentMethodService);
    this.channelService = injector.get(ChannelService);
    this.entityHydrator = injector.get(EntityHydrator);
  }
  async setOrderLineSellerChannel(ctx: RequestContext, orderLine: OrderLine): Promise<ID | undefined> {
    await this.entityHydrator.hydrate(ctx, orderLine, { relations: ['productVariant.product.channels'] });
    const variant = orderLine.productVariant;
    const product = variant.product;
    await this.entityHydrator.hydrate(ctx, product, { relations: ['channels'] });
    const channels = product.channels ?? [];
    const defaultChannel = await this.channelService.getDefaultChannel();
    if (channels.length === 2) {
      const sellerChannel = channels.find(c => !idsAreEqual(c.id, defaultChannel.id));
      return sellerChannel?.id;
    }
    return undefined;
  }
  async createSellerOrders(ctx: RequestContext, aggregateOrder: Order, lineGroups: Array<{ sellerChannelId: ID; lines: OrderLine[] }>) {
    const created: Order[] = [];
    for (const group of lineGroups) {
      const sellerOrder = await this.orderService.createSellerOrder(ctx, aggregateOrder.id, group.sellerChannelId, group.lines);
      await this.createPlatformFeeSurcharge(ctx, sellerOrder);
      created.push(sellerOrder);
    }
    return created;
  }
  async afterSellerOrdersCreated(ctx: RequestContext, aggregateOrder: Order, sellerOrders: Order[]) {
    const pm = await this.paymentMethodService.findOneByCode(ctx, CONNECTED_PAYMENT_METHOD_CODE);
    if (!pm || isGraphQlErrorResult(pm)) {
      throw new InternalServerError('Connected payment method not found');
    }
    const defaultChannel = await this.channelService.getDefaultChannel();
    for (const so of sellerOrders) {
      await this.entityHydrator.hydrate(ctx, so, { relations: ['channels'] });
      const sellerChannel = so.channels.find(c => !idsAreEqual(c.id, defaultChannel.id));
      if (!sellerChannel) continue;
      const connectedAccountId = (sellerChannel as any).seller?.customFields?.connectedAccountId as string | undefined;
      if (!connectedAccountId) continue;
      await this.orderService.addPaymentToOrder(ctx, so.id, {
        method: (pm as PaymentMethod).code,
        metadata: { connectedAccountId, transfer_group: aggregateOrder.code },
      });
    }
  }
  private async createPlatformFeeSurcharge(ctx: RequestContext, sellerOrder: Order) {
    const platformFee = Math.round(sellerOrder.totalWithTax * -(this.options.platformFeePercent / 100));
    await this.orderService.addSurchargeToOrder(ctx, sellerOrder.id, {
      sku: this.options.platformFeeSKU,
      description: 'Platform fee',
      listPrice: platformFee,
      listPriceIncludesTax: true,
    } as any);
  }
}
