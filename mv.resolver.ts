import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Permission, Ctx, RequestContext, Transaction } from '@vendure/core';
import { MultivendorService } from '../service/mv.service';
import type { CreateSellerInput } from '../types';
@Resolver()
export class MultivendorResolver {
  constructor(private readonly multivendorService: MultivendorService) {}
  @Mutation()
  @Transaction()
  @Allow(Permission.Public)
  registerNewSeller(
    @Ctx() ctx: RequestContext,
    @Args('input') input: { shopName: string; seller: CreateSellerInput; captchaToken: string },
  ) {
    return this.multivendorService.registerNewSeller(ctx, input);
  }
}
