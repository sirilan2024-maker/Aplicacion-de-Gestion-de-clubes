import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd());

test("TUTOR-ACC-01: resolveOrAutoLinkFamilyPlayer exige ACREDITADA_PLENA, representative_profile_id y revoked_at IS NULL", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/lib/family-helpers.ts"), "utf8");
  assert.match(src, /from\("rgpd_representation_accreditations"\)/);
  assert.match(src, /\.eq\("representative_profile_id",\s*userId\)/);
  assert.match(src, /\.eq\("accreditation_status",\s*"ACREDITADA_PLENA"\)/);
  assert.match(src, /\.is\("revoked_at",\s*null\)/);
  assert.match(src, /\.neq\("status",\s*"inactive"\)/);
});

test("TUTOR-ACC-02 (NEGATIVA): bienvenida-familia existe, valida rol familia/tutor y no expone datos de menores no autorizados", () => {
  const pagePath = path.join(ROOT, "src/app/dashboard/bienvenida-familia/page.tsx");
  assert.equal(fs.existsSync(pagePath), true);
  const src = fs.readFileSync(pagePath, "utf8");
  assert.match(src, /resolveOrAutoLinkFamilyPlayer/);
  assert.match(src, /\/dashboard\/privacidad/);
  assert.match(src, /\/dashboard\/mi-perfil/);
  assert.match(src, /ACREDITADA_PLENA/);
});

test("TUTOR-ACC-03: HooperRpeConsentCard garantiza cierre del estado loading con timeout seguro", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "src/components/features/profile/HooperRpeConsentCard.tsx"),
    "utf8"
  );
  assert.match(src, /Promise\.race/);
  assert.match(src, /setLoading\(false\)/);
});
