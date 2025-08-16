import 'dotenv/config';
import path from 'node:path';
import {
  DefaultJobQueuePlugin,
  DefaultSearchPlugin,
  DefaultSchedulerPlugin,
  LanguageCode,
  VendureConfig,
} from '@vendure/core';
import { EmailPlugin } from '@vendure/email-plugin';
import { MultivendorPlugin, vendorAdminVerificationEmail } from '../plugins/multivendor';

const strongPasswordValidation = {
  name: 'strongPasswordPolicy',
  validate: (password: string) => {
    if (!password || password.length < 8) return 'Password must be at least 8 characters long';
    if (!/\d/.test(password) || !/[A-Za-z]/.test(password)) return 'Password must include a letter and a number';
    return true;
  },
};

const emailTemplates = process.env.EMAIL_TEMPLATES_PATH || path.join(process.cwd(), 'plugins/multivendor/email/templates');

export const config: VendureConfig = {
  apiOptions: {
    port: 3000,
    adminApiPath: 'admin-api',
    shopApiPath: 'shop-api',
    adminApiPlayground: false,
    shopApiPlayground: false,
    adminApiDebug: false,
    shopApiDebug: false,
  },
  authOptions: {
    requireVerification: true,
    tokenMethod: 'cookie',
    passwordValidationStrategy: strongPasswordValidation as any,
    superadminCredentials: {
      identifier: 'superadmin',
      password: 'superadmin',
    },
  },
  dbConnectionOptions: {
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    username: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASS || 'postgres',
    database: process.env.DB_NAME || 'vendure',
    synchronize: false,
    logging: false,
    migrations: [],
    migrationsRun: false,
  },
  paymentOptions: {
    paymentMethodHandlers: [],
  },
  plugins: [
    DefaultJobQueuePlugin.init({ useDatabaseForBuffer: true }),
    DefaultSearchPlugin.init({}),
    DefaultSchedulerPlugin.init({}),
    EmailPlugin.init({
      transport: {
        type: 'smtp',
        host: process.env.SMTP_HOST || 'localhost',
        port: Number(process.env.SMTP_PORT || 1025),
        auth: process.env.SMTP_USER
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' }
          : undefined,
      },
      from: process.env.EMAIL_FROM || 'no-reply@example.com',
      handlers: [vendorAdminVerificationEmail],
      templatePath: emailTemplates,
    }),
    MultivendorPlugin.init({ platformFeePercent: 10, platformFeeSKU: 'FEE' }),
  ],
  defaultLanguageCode: LanguageCode.en,
};
