import { OrderType } from '@vendure/common/lib/generated-types';
import { ID } from '@vendure/common/lib/shared-types';
import {
  ChannelService,
  CustomOrderProcess,
  Order,
  OrderService,
  RequestContext,
  RequestContextService,
  TransactionalConnection,
  orderItemsAreDelivered,
  orderItemsArePartiallyDelivered,
  orderItemsArePartiallyShipped,
  orderItemsAreShipped,
} from '@vendure/core';
let connection: TransactionalConnection;
let requestContextService: RequestContextService;
let orderService: OrderService;
let channelService: ChannelService;
export const multivendorOrderProcess: CustomOrderProcess<'Created' | 'AddingItems' | 'ArrangingPayment' | 'PaymentAuthorized' | 'PaymentSettled' | 'Shipped' | 'PartiallyShipped' | 'Delivered' | 'PartiallyDelivered'> = {
  init(injector) {
    connection = injector.get(TransactionalConnection);
    requestContextService = injector.get(RequestContextService);
    orderService = injector.get(OrderService);
    channelService = injector.get(ChannelService);
  },
  async onTransitionEnd(_fromState, _toState, data) {
    const { ctx, order } = data;
    if (order.type !== OrderType.Aggregate) return;
    const defaultChannel = await channelService.getDefaultChannel();
    const defaultCtx = await requestContextService.create({ apiType: 'admin', channel: defaultChannel });
    const aggregate = await findOrderWithFulfillments(defaultCtx, order.id);
    const sellerOrders = await connection.getRepository(defaultCtx, Order).find({
      where: { aggregateOrderId: aggregate.id },
      relations: ['lines', 'fulfillments', 'fulfillments.lines'],
    });
    const states = sellerOrders.map(so => so.state);
    if (states.every(s => s === 'Shipped') || sellerOrders.every(so => orderItemsAreShipped(so))) {
      await orderService.transitionToState(defaultCtx, aggregate.id, 'Shipped');
    } else if (sellerOrders.some(so => orderItemsArePartiallyShipped(so))) {
      await orderService.transitionToState(defaultCtx, aggregate.id, 'PartiallyShipped');
    } else if (states.every(s => s === 'Delivered') || sellerOrders.every(so => orderItemsAreDelivered(so))) {
      await orderService.transitionToState(defaultCtx, aggregate.id, 'Delivered');
    } else if (sellerOrders.some(so => orderItemsArePartiallyDelivered(so))) {
      await orderService.transitionToState(defaultCtx, aggregate.id, 'PartiallyDelivered');
    }
  },
};
async function findOrderWithFulfillments(ctx: RequestContext, id: ID): Promise<Order> {
  return await connection.getEntityOrThrow(ctx, Order, id, {
    relations: ['lines', 'fulfillments', 'fulfillments.lines', 'fulfillments.lines.fulfillment'],
  });
}
