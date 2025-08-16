import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { LessThan } from 'typeorm';
import { RateLimitRecord } from './rate-limit.entity';
@Injectable()
export class RateLimitService {
  constructor(private readonly connection: TransactionalConnection) {}
  async checkAndConsume(ctx: RequestContext, bucket: string, key: string, windowSec: number, max: number): Promise<boolean> {
    const repo = this.connection.getRepository(ctx, RateLimitRecord);
    const since = new Date(Date.now() - windowSec * 1000);
    await repo.delete({ bucket, key, createdAt: LessThan(since) });
    const count = await repo.count({ where: { bucket, key } });
    if (count >= max) return false;
    await repo.save(new RateLimitRecord({ bucket, key }));
    return true;
  }
}
