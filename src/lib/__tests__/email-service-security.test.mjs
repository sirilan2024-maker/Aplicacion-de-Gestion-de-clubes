import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PROJECT_DIR =
  'C:/Users/siril/Documents/SPORTING SALADAR/GESTION INTEGRAL DEL CLUB/ANTIGRAVITY/work-prod-48927d9-salud-rendimiento';
const EMAIL_SERVICE_PATH = path.join(PROJECT_DIR, 'src/lib/email-service.ts');

test('SEC-RESEND-01 y SEC-RESEND-03: email-service.ts exige process.env.RESEND_API_KEY y elimina todo fallback secreto', () => {
  const src = fs.readFileSync(EMAIL_SERVICE_PATH, 'utf8');
  assert.doesNotMatch(src, /DEFAULT_RESEND_API_KEY/);
  assert.doesNotMatch(src, /Buffer\.from\([^)]+base64/i);
  assert.match(src, /const resendApiKey = process\.env\.RESEND_API_KEY\?\.trim\(\);/);
  assert.match(src, /getSmtpTransporter\(\)/);
});

test('SEC-RESEND-02: sin SMTP ni RESEND_API_KEY devuelve error controlado sin secretos', () => {
  const src = fs.readFileSync(EMAIL_SERVICE_PATH, 'utf8');
  assert.match(src, /Proveedor de correo no configurado/);
  assert.doesNotMatch(src, /re_[A-Za-z0-9]{15,}/);
});

test('SEC-RESEND-04: ausencia de claves API incrustadas en src/lib/email-service.ts', () => {
  const src = fs.readFileSync(EMAIL_SERVICE_PATH, 'utf8');
  assert.doesNotMatch(src, /(sk_live_|sk_test_|gsk_|AIzaSy|re_[A-Za-z0-9]{15,})/);
});
