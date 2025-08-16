import { EmailEventListener } from '@vendure/email-plugin';
import { LanguageCode } from '@vendure/core';
import { VendorAdminCreatedEvent } from '../events/vendor-admin-created.event';
export const vendorAdminVerificationEmail = new EmailEventListener('vendor-admin-verification')
  .on(VendorAdminCreatedEvent)
  .setRecipient(event => event.emailAddress)
  .setFrom(() => process.env.EMAIL_FROM || 'no-reply@example.com')
  .setSubject(event => (event.languageCode === LanguageCode.ar ? 'تأكيد بريدك كبائع' : 'Verify your vendor account'))
  .setTemplateVars(event => ({
    shopName: event.shopName,
    verifyUrl: `${process.env.PUBLIC_VERIFY_URL || 'http://localhost:3000/verify'}?token=${encodeURIComponent(event.verificationToken)}`,
  }))
  .setTemplate('vendor-admin-verification');
