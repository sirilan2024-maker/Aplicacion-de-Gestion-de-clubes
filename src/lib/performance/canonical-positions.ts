export type CanonicalPosition = 'Portero' | 'Defensa' | 'Centrocampista' | 'Extremo' | 'Delantero' | 'Jugador';

/**
 * Normaliza las cadenas heterogéneas de demarcación a 5 categorías canónicas de fútbol.
 * 
 * Orden de precedencia estricto:
 * 1. Portero (arquero, guardameta, por, pt)
 * 2. Delantero (delantero centro, ariete, punta, dc)
 * 3. Centrocampista (mediocentro, centrocampista central, pivote, volante, mc, mcd, mco)
 *    -> Evaluado antes que defensa para evitar que "centrocampista central" o "mediocentro defensivo"
 *       se confundan erróneamente con defensores centrales.
 * 4. Extremo (extremo, interior, banda, ala, ei, ed)
 * 5. Defensa (defensa central, lateral, carrilero, zaguero, dfc, ld, li)
 */
export function normalizeCanonicalPosition(rawPos?: string | null): CanonicalPosition {
  if (!rawPos) return 'Jugador';
  const p = rawPos.toUpperCase().trim();

  // 1. Portero
  if (
    p.includes('PORTERO') ||
    p.includes('ARQUERO') ||
    p.includes('GUARDAMETA') ||
    p === 'POR' ||
    p === 'PT' ||
    p.includes('GOALKEEPER')
  ) {
    return 'Portero';
  }

  // 2. Delantero
  if (
    p.includes('DELANTERO') ||
    p.includes('PUNTA') ||
    p.includes('ARIETE') ||
    p.includes('ATACANTE') ||
    p === 'DEL' ||
    p === 'DC'
  ) {
    return 'Delantero';
  }

  // 3. Centrocampista (Prioridad sobre Defensa Central)
  if (
    p.includes('CENTROCAMPISTA') ||
    p.includes('MEDIOCENTRO') ||
    p.includes('MEDIO') ||
    p.includes('PIVOTE') ||
    p.includes('VOLANTE') ||
    p === 'MC' ||
    p === 'MCD' ||
    p === 'MCO' ||
    p === 'MED' ||
    p.includes('MIDFIELDER')
  ) {
    return 'Centrocampista';
  }

  // 4. Extremo / Banda / Interior
  if (
    p.includes('EXTREMO') ||
    p.includes('BANDA') ||
    p.includes('ALA') ||
    p.includes('INTERIOR') ||
    p === 'EXT' ||
    p === 'EI' ||
    p === 'ED' ||
    p.includes('WINGER')
  ) {
    return 'Extremo';
  }

  // 5. Defensa / Central / Lateral
  if (
    p.includes('DEFENSA') ||
    p.includes('CENTRAL') ||
    p.includes('LATERAL') ||
    p.includes('CARRILERO') ||
    p.includes('ZAGUERO') ||
    p === 'DEF' ||
    p === 'DF' ||
    p === 'LD' ||
    p === 'LI' ||
    p === 'DFC'
  ) {
    return 'Defensa';
  }

  return 'Jugador';
}
