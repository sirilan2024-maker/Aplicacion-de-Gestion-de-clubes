import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const privacidadPage = fs.readFileSync(path.join(root, 'src/app/dashboard/privacidad/page.tsx'), 'utf8');
const firstAccessComp = fs.readFileSync(path.join(root, 'src/components/rgpd/RgpdFirstAccessNotice.tsx'), 'utf8');
const dashboardLayout = fs.readFileSync(path.join(root, 'src/app/dashboard/layout.tsx'), 'utf8');
const actionsSrc = fs.readFileSync(path.join(root, 'src/app/actions/flexible-rgpd-actions.ts'), 'utf8');

test('ONB-01: /dashboard/privacidad contiene los 6 apartados y botones independientes ACEPTO / NO ACEPTO / REVOCAR', () => {
  assert.match(privacidadPage, /1\. Información general RGPD/);
  assert.match(privacidadPage, /seguimiento_rpe_entrenamiento/);
  assert.match(privacidadPage, /seguimiento_hooper_15_plus/);
  assert.match(privacidadPage, /tratamiento_salud_clinica/);
  assert.match(privacidadPage, /tratamiento_antropometria/);
  assert.match(privacidadPage, /difusion_web/);
  assert.match(privacidadPage, /ACEPTO/);
  assert.match(privacidadPage, /NO ACEPTO/);
  assert.match(privacidadPage, /REVOCAR/);
});

test('ONB-02: Casilla de lectura inicialmente desmarcada (useState(false)) y separada de los consentimientos opcionales', () => {
  assert.match(privacidadPage, /const \[readChecked, setReadChecked\] = useState\(false\)/);
  assert.match(privacidadPage, /disabled=\{!eligible \|\| !readChecked \|\| busyKey !== null\}/);
  assert.match(privacidadPage, /computeSha256Hex/);
});

test('ONB-03: Aviso no bloqueante de primer/siguiente acceso montado en DashboardLayout', () => {
  assert.match(dashboardLayout, /RgpdFirstAccessNotice/);
  assert.match(firstAccessComp, /!res\.policyReadAt/);
  assert.match(firstAccessComp, /href="\/dashboard\/privacidad"/);
});

test('ONB-04: Acción de servidor registra decisión con SHA-256, exige ACREDITADA_PLENA en menores y separa autorización de módulo habilitado', () => {
  assert.match(actionsSrc, /document_sha256/);
  assert.match(actionsSrc, /module_enabled/);
  assert.match(actionsSrc, /ACREDITADA_PLENA/);
});

test('ONB-05: /dashboard/privacidad no muestra mensajes técnicos de kill-switch ni "Módulo BLOQUEADO" al usuario', () => {
  assert.doesNotMatch(privacidadPage, /Módulo BLOQUEADO/i);
  assert.doesNotMatch(privacidadPage, /NO activa la recogida/i);
  assert.doesNotMatch(privacidadPage, /kill-switch/i);
});

test('ONB-06: Ninguna finalidad preseleccionada (sin defaultChecked/defaultValue, botones neutros, "Sin decisión registrada" y "Estado histórico registrado")', () => {
  assert.doesNotMatch(privacidadPage, /defaultChecked|defaultValue/);
  assert.match(privacidadPage, /Sin decisión registrada/);
  assert.match(privacidadPage, /Estado histórico registrado:/);
  assert.match(privacidadPage, /status === "OTORGADO" &&/);
  assert.doesNotMatch(privacidadPage, /bg-emerald-700.*ACEPTO/s);
});
