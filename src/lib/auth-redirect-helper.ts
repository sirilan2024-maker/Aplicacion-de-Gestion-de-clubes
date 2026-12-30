/**
 * Resolución determinista de la ruta de redirección post-login.
 * Prioriza los roles clínicos adicionales (`fisio`, `medico`) sobre `utillero`,
 * respetando siempre el estado fail-closed / parada de emergencia de Salud Clínica.
 */
export function resolvePostLoginDestination(params: {
  role?: string | null;
  roles?: string[] | null;
  isClinicalModuleActive: boolean;
  linkedTutorPlayerId?: string | null;
}): string {
  const role = String(params.role || 'coach').toLowerCase().trim();
  const roles = (params.roles || [])
    .filter(Boolean)
    .map((r) => String(r).toLowerCase().trim());

  const hasClinicalRole =
    role === 'fisio' ||
    role === 'medico' ||
    roles.includes('fisio') ||
    roles.includes('medico');

  if (role === 'admin' || role === 'superadmin') {
    return '/admin/inicio';
  }
  if (role === 'coordinador' || role === 'coordinador_general') {
    return '/admin/coordinador';
  }
  if (role === 'coach' || role === 'entrenador') {
    return '/dashboard/mis-equipos';
  }
  if (role === 'metodologo' || role === 'metodologia') {
    return '/admin/metodologia';
  }
  if (hasClinicalRole) {
    return params.isClinicalModuleActive ? '/dashboard/salud' : '/dashboard/mi-perfil';
  }
  if (role === 'utillero') {
    return '/dashboard/utilleria';
  }
  if (role === 'jugador') {
    return '/dashboard';
  }
  if (role === 'tutor' || role === 'familia' || role === 'family') {
    return params.linkedTutorPlayerId
      ? `/dashboard/family/e/${params.linkedTutorPlayerId}/perfil`
      : '/dashboard/family';
  }
  if (roles.includes('admin') || roles.includes('superadmin')) {
    return '/admin/inicio';
  }
  if (roles.includes('coordinador') || roles.includes('coordinador_general')) {
    return '/admin/coordinador';
  }
  if (roles.includes('coach') || roles.includes('entrenador')) {
    return '/dashboard/mis-equipos';
  }
  return '/dashboard/mi-perfil';
}
