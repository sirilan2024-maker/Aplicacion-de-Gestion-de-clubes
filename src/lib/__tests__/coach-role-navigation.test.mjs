import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const sidebarSrc = fs.readFileSync(path.resolve(root, 'src/components/layout/sidebar.tsx'), 'utf8');
const mobileSrc = fs.readFileSync(path.resolve(root, 'src/components/layout/MobileNavigation.tsx'), 'utf8');

function resolveNavLookupRoles(allUserRoles) {
  return allUserRoles.includes('coach') && !allUserRoles.includes('entrenador')
    ? [...allUserRoles, 'entrenador']
    : allUserRoles;
}

test('COACH-NAV-01: sidebar.tsx y MobileNavigation.tsx normalizan coach -> entrenador al consultar role_navigation', () => {
  assert.match(sidebarSrc, /const navLookupRoles =[\s\S]*?allUserRoles\.includes\('coach'\)[\s\S]*?\['coach'\]|\.\.\.allUserRoles, 'entrenador'/);
  assert.match(sidebarSrc, /\.in\('role', navLookupRoles\)/);
  assert.match(mobileSrc, /const navLookupRoles =[\s\S]*?allUserRoles\.includes\('coach'\)[\s\S]*?\.\.\.allUserRoles, 'entrenador'/);
  assert.match(mobileSrc, /\.in\('role', navLookupRoles\)/);
});

test('COACH-NAV-02: Coach incluye entrenador sin duplicar y sin mutar roles originales', () => {
  const orig = ['coach'];
  const lookup = resolveNavLookupRoles(orig);
  assert.deepEqual(lookup, ['coach', 'entrenador']);
  assert.deepEqual(orig, ['coach']);
  assert.deepEqual(resolveNavLookupRoles(['coach', 'entrenador']), ['coach', 'entrenador']);
});

test('COACH-NAV-03: Admin, Fisio, Jugador y Tutor no reciben el alias entrenador', () => {
  assert.deepEqual(resolveNavLookupRoles(['admin']), ['admin']);
  assert.deepEqual(resolveNavLookupRoles(['utillero', 'fisio']), ['utillero', 'fisio']);
  assert.deepEqual(resolveNavLookupRoles(['jugador']), ['jugador']);
  assert.deepEqual(resolveNavLookupRoles(['familia']), ['familia']);
});

test('COACH-NAV-04: Restricciones de Salud Clínica y Utillería permanecen intactas en escritorio y móvil', () => {
  assert.match(sidebarSrc, /if\s*\(n\.href\.startsWith\("\/dashboard\/salud"\)\)\s*\{\s*return false;\s*\}/);
  assert.match(mobileSrc, /if\s*\(item\.href\.startsWith\('\/dashboard\/salud'\)\)\s*return false;/);
  assert.match(sidebarSrc, /if\s*\(isClinicalOnly\s*&&\s*n\.href\s*===\s*"\/dashboard\/utilleria"\)/);
  assert.match(mobileSrc, /userRole === 'utillero' && !isClinicalMobile/);
});
