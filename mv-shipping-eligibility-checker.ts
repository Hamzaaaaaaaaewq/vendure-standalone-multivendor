import { LanguageCode } from '@vendure/common/lib/generated-types';
import { ChannelService, EntityHydrator, ShippingEligibilityChecker, idsAreEqual } from '@vendure/core';
let hydrator: EntityHydrator;
let channelService: ChannelService;
export const multivendorShippingEligibilityChecker = new ShippingEligibilityChecker({
  code: 'multivendor-shipping-eligibility-checker',
  description: [{ languageCode: LanguageCode.en, value: 'Multivendor Shipping Eligibility Checker' }],
  args: {},
  init: injector => { hydrator = injector.get(EntityHydrator); channelService = injector.get(ChannelService); },
  check: async (ctx, order, _args, method) => {
    await hydrator.hydrate(ctx, method, { relations: ['channels'] });
    await hydrator.hydrate(ctx, order, { relations: ['lines'] });
    const defaultChannel = await channelService.getDefaultChannel();
    const sellerChannel = method.channels.find(c => !idsAreEqual(c.id, defaultChannel.id));
    if (!sellerChannel) { return true; }
    return order.lines.some(l => idsAreEqual((l as any).sellerChannelId ?? undefined, sellerChannel.id));
  },
});
