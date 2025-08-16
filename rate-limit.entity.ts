import { DeepPartial } from '@vendure/common/lib/shared-types';
import { Entity, Column, PrimaryGeneratedColumn, Index, CreateDateColumn } from 'typeorm';
@Entity()
export class RateLimitRecord {
  constructor(input?: DeepPartial<RateLimitRecord>) { Object.assign(this, input); }
  @PrimaryGeneratedColumn()
  id!: number;
  @Index()
  @Column({ type: 'varchar', length: 64 })
  bucket!: string;
  @Index()
  @Column({ type: 'varchar', length: 128 })
  key!: string;
  @Index()
  @CreateDateColumn()
  createdAt!: Date;
}
