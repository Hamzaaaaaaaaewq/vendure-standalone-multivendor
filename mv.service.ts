import { Injectable } from '@nestjs/common';
import { CreateAdministratorInput, LanguageCode, Permission } from '@vendure/common/lib/generated-types';
import { normalizeString } from '@vendure/common/lib/normalize-string';
import {
  AdministratorService,
  Channel,
  ChannelService,
  ConfigService,
  defaultShippingCalculator,
  EventBus,
  InternalServerError,
  manualFulfillmentHandler,
  RequestContext,
  RequestContextService,
  RoleService,
  SellerService,
  ShippingMethodService,
  StockLocationService,
  TransactionalConnection,
  User,
  UserService,
  Logger,
} from '@vendure/core';
import type { CreateSellerInput } from '../types';
import { RATE_LIMIT_BUCKET } from '../constants';
import { CaptchaService } from '../security/captcha.service';
import { RateLimitService } from '../security/rate-limit.service';
import { VendorAdminCreatedEvent } from '../events/vendor-admin-created.event';

@Injectable()
export class MultivendorService {
  constructor(
    private readonly administratorService: AdministratorService,
    private readonly sellerService: SellerService,
    private readonly roleService: RoleService,
    private readonly channelService: ChannelService,
    private readonly shippingMethodService: ShippingMethodService,
    private readonly stockLocationService: StockLocationService,
    private readonly userService: UserService,
    private readonly configService: ConfigService,
    private readonly requestContextService: RequestContextService,
    private readonly connection: TransactionalConnection,
    private readonly captcha: CaptchaService,
    private readonly rateLimit: RateLimitService,
    private readonly eventBus: EventBus,
  ) {}

  async registerNewSeller(
    ctx: RequestContext,
    input: { shopName: string; seller: CreateSellerInput; captchaToken: string },
  ) {
    const remoteIp = (ctx as any)?.req?.headers?.['x-forwarded-for'] ?? (ctx as any)?.req?.socket?.remoteAddress ?? '';
    const remoteKey = Array.isArray(remoteIp) ? remoteIp[0] : String(remoteIp || 'unknown');

    const captchaOk = await this.captcha.verify(input.captchaToken, remoteKey);
    if (!captchaOk) throw new InternalServerError('CAPTCHA verification failed');

    const okIp = await this.rateLimit.checkAndConsume(ctx, RATE_LIMIT_BUCKET, remoteKey, 3600, 10);
    const emailKey = input.seller.emailAddress.trim().toLowerCase();
    const okEmail = await this.rateLimit.checkAndConsume(ctx, RATE_LIMIT_BUCKET, emailKey, 3600, 10);
    if (!okIp || !okEmail) throw new InternalServerError('Too many registration attempts, please try later');

    const identifier = emailKey;
    const existing = await this.connection.rawConnection.getRepository(User).findOne({ where: { identifier } });
    if (existing) throw new InternalServerError('Email address already registered');

    const passwordValid = await this.userService.validatePassword(ctx, input.seller.password);
    if (passwordValid !== true) throw new InternalServerError((passwordValid as any)?.message ?? 'Password does not meet policy');

    const superCtx = await this.getSuperAdminContext(ctx);

    const seller = await this.sellerService.create(superCtx, {
      name: input.shopName,
      customFields: { connectedAccountId: '' },
    });

    const defaultChannel = await this.channelService.getDefaultChannel();
    const code = normalizeString(input.shopName, '-');
    const channel = await this.channelService.create(superCtx, {
      code,
      token: `${code}-token`,
      sellerId: seller.id,
      currencyCode: defaultChannel.defaultCurrencyCode,
      defaultLanguageCode: defaultChannel.defaultLanguageCode,
      pricesIncludeTax: defaultChannel.pricesIncludeTax,
      defaultShippingZoneId: defaultChannel.defaultShippingZone.id,
      defaultTaxZoneId: defaultChannel.defaultTaxZone.id,
    });

    const role = await this.roleService.create(superCtx, {
      code: `${code}-admin`,
      description: `Vendor Admin for ${input.shopName}`,
      channelIds: [channel.id],
      permissions: [
        Permission.ReadCatalog,
        Permission.CreateCatalog,
        Permission.UpdateCatalog,
        Permission.DeleteCatalog,
        Permission.ReadOrder,
        Permission.UpdateOrder,
        Permission.ReadCustomer,
        Permission.ReadPaymentMethod,
        Permission.ReadShippingMethod,
        Permission.ReadCountry,
        Permission.ReadZone,
        Permission.ReadTag,
        Permission.CreateTag,
        Permission.UpdateTag,
        Permission.DeleteTag,
      ],
    });

    const adminInput: CreateAdministratorInput = {
      firstName: input.seller.firstName,
      lastName: input.seller.lastName,
      emailAddress: identifier,
      password: input.seller.password,
      roleIds: [role.id],
    };
    const administrator = await this.administratorService.create(superCtx, adminInput);
    const user = administrator.user;

    if (this.configService.authOptions.requireVerification) {
      const token = await this.userService.setVerificationToken(superCtx, user);
      const language = ctx.languageCode ?? LanguageCode.en;
      this.eventBus.publish(new VendorAdminCreatedEvent(superCtx, identifier, input.shopName, token, language));
    }

    await this.createSellerShippingMethod(superCtx, input.shopName, channel);
    await this.createSellerStockLocation(superCtx, input.shopName, channel);

    Logger.info(`Registered seller "${input.shopName}" (${identifier})`, 'MultiVendorPlugin');
    return channel;
  }

  private async createSellerShippingMethod(ctx: RequestContext, shopName: string, channel: Channel) {
    await this.shippingMethodService.create(ctx, {
      code: `${channel.code}-standard`,
      translations: [{ languageCode: LanguageCode.en, name: `${shopName} Standard Shipping` }],
      fulfillmentHandler: manualFulfillmentHandler.code,
      calculator: {
        code: defaultShippingCalculator.code,
        arguments: [
          { name: 'rate', value: '0' },
          { name: 'priceIncludesTax', value: 'true' },
        ],
      },
      checker: { code: 'multivendor-shipping-eligibility-checker', arguments: [] },
      customFields: {},
    });
  }

  private async createSellerStockLocation(ctx: RequestContext, shopName: string, channel: Channel) {
    await this.stockLocationService.create(ctx, {
      name: `${shopName} Stock`,
      description: `Default stock location for ${shopName}`,
      enabled: true,
      channelIds: [channel.id],
    });
  }

  private async getSuperAdminContext(ctx: RequestContext): Promise<RequestContext> {
    const { superadminCredentials } = this.configService.authOptions;
    const superUser = await this.connection.getRepository(ctx, User).findOne({
      where: { identifier: superadminCredentials.identifier.toLowerCase() },
    });
    if (!superUser) throw new InternalServerError('SuperAdmin user not found');
    return this.requestContextService.create({ apiType: 'admin', user: superUser });
  }
}
