import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePostLoginDestination } from '../auth-redirect-helper.ts';

test('REDIRECT-01: Fisio (role=utillero, roles=[fisio]) con Salud activo -> /dashboard/salud', () => {
  const dest = resolvePostLoginDestination({
    role: 'utillero',
    roles: ['fisio'],
    isClinicalModuleActive: true,
  });
  assert.equal(dest, '/dashboard/salud');
});

test('REDIRECT-02: Médico (role=utillero, roles=[medico]) con Salud activo -> /dashboard/salud', () => {
  const dest = resolvePostLoginDestination({
    role: 'utillero',
    roles: ['medico'],
    isClinicalModuleActive: true,
  });
  assert.equal(dest, '/dashboard/salud');
});

test('REDIRECT-03: Utillero normal sin rol clínico -> /dashboard/utilleria', () => {
  assert.equal(
    resolvePostLoginDestination({ role: 'utillero', roles: [], isClinicalModuleActive: true }),
    '/dashboard/utilleria'
  );
  assert.equal(
    resolvePostLoginDestination({ role: 'utillero', roles: ['utillero'], isClinicalModuleActive: false }),
    '/dashboard/utilleria'
  );
});

test('REDIRECT-04: Fisio con Salud apagado o emergency stop activo (fail-closed) -> /dashboard/mi-perfil', () => {
  const destOff = resolvePostLoginDestination({
    role: 'utillero',
    roles: ['fisio'],
    isClinicalModuleActive: false,
  });
  assert.equal(destOff, '/dashboard/mi-perfil');
  assert.notEqual(destOff, '/dashboard/salud');
  assert.notEqual(destOff, '/dashboard/utilleria');
});

test('REDIRECT-05: Admin, Entrenador/Coach, Jugador y Familia sin regresiones', () => {
  assert.equal(resolvePostLoginDestination({ role: 'admin', roles: ['admin'], isClinicalModuleActive: false }), '/admin/inicio');
  assert.equal(resolvePostLoginDestination({ role: 'coach', roles: ['coach'], isClinicalModuleActive: false }), '/dashboard/mis-equipos');
  assert.equal(resolvePostLoginDestination({ role: 'entrenador', roles: ['entrenador'], isClinicalModuleActive: false }), '/dashboard/mis-equipos');
  assert.equal(resolvePostLoginDestination({ role: 'jugador', roles: ['jugador'], isClinicalModuleActive: false }), '/dashboard');
  assert.equal(resolvePostLoginDestination({ role: 'familia', roles: ['familia'], isClinicalModuleActive: false }), '/dashboard/family');
  assert.equal(
    resolvePostLoginDestination({ role: 'familia', roles: ['familia'], isClinicalModuleActive: false, linkedTutorPlayerId: 'p-123' }),
    '/dashboard/family/e/p-123/perfil'
  );
});
