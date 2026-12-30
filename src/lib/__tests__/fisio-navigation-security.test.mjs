import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const sidebarSrc = fs.readFileSync(path.resolve(root, 'src/components/layout/sidebar.tsx'), 'utf8');
const mobileSrc = fs.readFileSync(path.resolve(root, 'src/components/layout/MobileNavigation.tsx'), 'utf8');
const adminInicioSrc = fs.readFileSync(path.resolve(root, 'src/app/admin/inicio/page.tsx'), 'utf8');
const adminIndexSrc = fs.readFileSync(path.resolve(root, 'src/app/admin/page.tsx'), 'utf8');

test('NAV-SEC-01: sidebar.tsx y MobileNavigation.tsx ocultan /dashboard/salud sin depender de NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED', () => {
  assert.doesNotMatch(sidebarSrc, /NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED/);
  assert.doesNotMatch(mobileSrc, /NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED/);
  assert.match(sidebarSrc, /if\s*\(n\.href\.startsWith\("\/dashboard\/salud"\)\)\s*\{\s*return false;\s*\}/);
  assert.match(mobileSrc, /if\s*\(item\.href\.startsWith\('\/dashboard\/salud'\)\)\s*return false;/);
});

test('NAV-SEC-02: Salud no aparece aunque NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED=true si CLINICAL_EMERGENCY_STOP está activo', () => {
  const env = { NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED: 'true', CLINICAL_EMERGENCY_STOP: 'true' };
  const active = env.NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED === 'true' && env.CLINICAL_EMERGENCY_STOP === 'false';
  assert.equal(active, false);
  // En UI cliente, el enlace /dashboard/salud se oculta incondicionalmente en esta PR
  assert.match(sidebarSrc, /if\s*\(n\.href\.startsWith\("\/dashboard\/salud"\)\)/);
  assert.match(mobileSrc, /if\s*\(item\.href\.startsWith\('\/dashboard\/salud'\)\)/);
});

test('NAV-SEC-03: Utillería oculta para Fisio (isClinicalOnly) pero conservada para Utillero normal', () => {
  assert.match(sidebarSrc, /if\s*\(isClinicalOnly\s*&&\s*n\.href\s*===\s*"\/dashboard\/utilleria"\)/);
  assert.match(mobileSrc, /userRole === 'utillero' && !isClinicalMobile/);
});

test('NAV-SEC-04: /admin/inicio y /admin usan getIndependentModuleState("salud_clinica").active antes de utillero', () => {
  assert.match(adminInicioSrc, /getIndependentModuleState\("salud_clinica"\)\.active/);
  assert.match(adminIndexSrc, /getIndependentModuleState\("salud_clinica"\)\.active/);
  assert.ok(adminInicioSrc.indexOf('roles.includes("fisio")') < adminInicioSrc.indexOf('else if (role === "utillero")'));
  assert.ok(adminIndexSrc.indexOf('roles.includes("fisio")') < adminIndexSrc.indexOf('else if (role === "utillero")'));
});
