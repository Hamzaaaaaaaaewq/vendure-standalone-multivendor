import { LanguageCode, RequestContext, VendureEvent } from '@vendure/core';
export class VendorAdminCreatedEvent extends VendureEvent {
  constructor(
    public ctx: RequestContext,
    public readonly emailAddress: string,
    public readonly shopName: string,
    public readonly verificationToken: string,
    public readonly languageCode: LanguageCode,
  ) { super(); }
}
