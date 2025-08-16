import { ChannelService, EntityHydrator, idsAreEqual, Injector, Order, RequestContext, ShippingLine, ShippingLineAssignmentStrategy } from '@vendure/core';
export class MultivendorShippingLineAssignmentStrategy implements ShippingLineAssignmentStrategy {
  private channelService!: ChannelService; private entityHydrator!: EntityHydrator;
  init(injector: Injector) { this.channelService = injector.get(ChannelService); this.entityHydrator = injector.get(EntityHydrator); }
  async assignShippingLineToOrderLines(ctx: RequestContext, shippingLine: ShippingLine, order: Order) {
    const defaultChannel = await this.channelService.getDefaultChannel();
    await this.entityHydrator.hydrate(ctx, shippingLine, { relations: ['shippingMethod.channels'] });
    const { channels } = shippingLine.shippingMethod;
    if (channels.length === 2) {
      const sellerChannel = channels.find(c => !idsAreEqual(c.id, defaultChannel.id));
      if (sellerChannel) { return order.lines.filter(line => idsAreEqual((line as any).sellerChannelId ?? undefined, sellerChannel.id)); }
    }
    return order.lines;
  }
}
