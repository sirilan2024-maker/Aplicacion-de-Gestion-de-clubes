import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const dashboardPagePath = path.resolve(process.cwd(), 'src/app/dashboard/page.tsx');
const dashboardPageSource = fs.readFileSync(dashboardPagePath, 'utf8');

function evaluateDashboardRoute({ role, userRoles = [], env = {} }) {
  const clinicalEnabled = env.NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED === 'true';
  const clinicalEmergencyStop = env.CLINICAL_EMERGENCY_STOP !== 'false';
  const clinicalActive = clinicalEnabled && !clinicalEmergencyStop;

  const r = String(role || '').toLowerCase().trim();
  const roles = userRoles.map((x) => String(x).toLowerCase().trim());

  if (r === 'admin' || r === 'superadmin') return '/admin/inicio';
  if (r === 'coordinador' || r === 'coordinador_general') return '/admin/coordinador';
  if (['coach', 'entrenador'].includes(r)) return '/dashboard/mis-equipos';
  if (r === 'metodologo' || r === 'metodologia') return '/admin/metodologia';
  if (r === 'fisio' || r === 'medico' || roles.includes('fisio') || roles.includes('medico')) {
    return clinicalActive ? '/dashboard/salud' : '/dashboard/mi-perfil';
  }
  if (r === 'utillero') return '/dashboard/utilleria';
  if (['jugador', 'tutor', 'familia', 'family'].includes(r)) return '/dashboard/bienvenida-familia';
  return '/dashboard/mi-perfil';
}

test('DASH-PAGE-01: src/app/dashboard/page.tsx evalúa fisio/medico antes de utillero usando getIndependentModuleState', () => {
  assert.match(dashboardPageSource, /import\s+\{\s*getIndependentModuleState\s*\}\s+from\s+"@\/lib\/performance\/module-flags"/);
  const idxClinical = dashboardPageSource.indexOf('userRoles.includes("fisio")');
  const idxUtillero = dashboardPageSource.indexOf('} else if (role === "utillero")');
  assert.ok(idxClinical > 0, 'Debe existir la rama de fisio/medico en src/app/dashboard/page.tsx');
  assert.ok(idxUtillero > 0, 'Debe conservarse la rama de utillero en src/app/dashboard/page.tsx');
  assert.ok(idxClinical < idxUtillero, 'La rama fisio/medico debe evaluarse ANTES de utillero');
  assert.match(dashboardPageSource, /getIndependentModuleState\("salud_clinica"\)\.active\s*\?\s*"\/dashboard\/salud"\s*:\s*"\/dashboard\/mi-perfil"/);
});

test('DASH-PAGE-02: Fisio y Médico con role=utillero y Salud activo -> /dashboard/salud', () => {
  const envActive = { NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED: 'true', CLINICAL_EMERGENCY_STOP: 'false' };
  assert.equal(evaluateDashboardRoute({ role: 'utillero', userRoles: ['fisio'], env: envActive }), '/dashboard/salud');
  assert.equal(evaluateDashboardRoute({ role: 'utillero', userRoles: ['medico'], env: envActive }), '/dashboard/salud');
});

test('DASH-PAGE-03: Fisio y Médico con Salud apagado o emergency stop activo -> /dashboard/mi-perfil (fail-closed)', () => {
  assert.equal(evaluateDashboardRoute({ role: 'utillero', userRoles: ['fisio'], env: {} }), '/dashboard/mi-perfil');
  assert.equal(
    evaluateDashboardRoute({ role: 'utillero', userRoles: ['fisio'], env: { NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED: 'true', CLINICAL_EMERGENCY_STOP: 'true' } }),
    '/dashboard/mi-perfil'
  );
  assert.equal(
    evaluateDashboardRoute({ role: 'utillero', userRoles: ['medico'], env: { NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED: 'true' } }),
    '/dashboard/mi-perfil'
  );
});

test('DASH-PAGE-04: Utillero normal sin rol clínico sigue en /dashboard/utilleria', () => {
  assert.equal(evaluateDashboardRoute({ role: 'utillero', userRoles: [], env: {} }), '/dashboard/utilleria');
  assert.equal(evaluateDashboardRoute({ role: 'utillero', userRoles: ['utillero'], env: { NEXT_PUBLIC_CLINICAL_HEALTH_ENABLED: 'true', CLINICAL_EMERGENCY_STOP: 'false' } }), '/dashboard/utilleria');
});

test('DASH-PAGE-05: Admin, Coach, Jugador y Familia conservan sus destinos', () => {
  assert.equal(evaluateDashboardRoute({ role: 'admin', userRoles: ['admin'] }), '/admin/inicio');
  assert.equal(evaluateDashboardRoute({ role: 'coach', userRoles: ['coach'] }), '/dashboard/mis-equipos');
  assert.equal(evaluateDashboardRoute({ role: 'jugador', userRoles: ['jugador'] }), '/dashboard/bienvenida-familia');
  assert.equal(evaluateDashboardRoute({ role: 'familia', userRoles: ['familia'] }), '/dashboard/bienvenida-familia');
});
