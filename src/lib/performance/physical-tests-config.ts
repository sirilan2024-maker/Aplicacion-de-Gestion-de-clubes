/**
 * Sporting Saladar — Configuración de Baterías de Test Físicos y Antropometría
 * Archivo: src/lib/performance/physical-tests-config.ts
 * 
 * Baterías de evaluación de rendimiento aprobadas por Joaquín (Preparador Físico):
 * - Velocidad: 10m y 30m (aceleración y velocidad punta).
 * - Saltos: CMJ (Countermovement Jump) y Abalakov (fuerza explosivo-elástica del tren inferior).
 * - Agilidad: Test Illinois y Test 5-10-5 (capacidad de cambio de dirección).
 * - Fuerza: Dinamometría isométrica y 1RM estimado submáximo.
 * - Antropometría: Talla, Peso, IMC y % Grasa corporal (plicometría/bioimpedancia).
 */

export type PhysicalTestCategory = 'velocidad' | 'saltos' | 'agilidad' | 'fuerza' | 'antropometria';

export interface PhysicalTestDefinition {
  id: string;
  name: string;
  category: PhysicalTestCategory;
  categoryLabel: string;
  unit: string;
  protocol: string;
  evaluatorDefault: string;
  orientation: 'lower_is_better' | 'higher_is_better' | 'optimal_range';
  optimalMin?: number;
  optimalMax?: number;
  description: string;
  equipment: string;
}

export const PHYSICAL_TEST_BATTERIES: PhysicalTestDefinition[] = [
  // 1. VELOCIDAD
  {
    id: 'sprint_10m',
    name: 'Sprint 10m (Aceleración)',
    category: 'velocidad',
    categoryLabel: 'Velocidad',
    unit: 's',
    protocol: 'Salida en posición estática 0.5m tras la primera línea. Cronometraje por fotocélulas electrónicas.',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'lower_is_better',
    optimalMin: 1.65,
    optimalMax: 1.80,
    description: 'Mide la capacidad de aceleración inicial y potencia reactiva en los primeros metros.',
    equipment: 'Fotocélulas de doble haz / Conos de delimitación',
  },
  {
    id: 'sprint_30m',
    name: 'Sprint 30m (Velocidad Lanzada)',
    category: 'velocidad',
    categoryLabel: 'Velocidad',
    unit: 's',
    protocol: 'Salida estática. Registro de tiempo acumulado a los 30m con dos intentos y descanso de 3 min.',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'lower_is_better',
    optimalMin: 3.95,
    optimalMax: 4.25,
    description: 'Evalúa la velocidad máxima absoluta y la eficiencia de zancada en fútbol.',
    equipment: 'Fotocélulas a 0m y 30m / Cinta métrica homologada',
  },

  // 2. SALTOS
  {
    id: 'jump_cmj',
    name: 'Salto CMJ (Countermovement Jump)',
    category: 'saltos',
    categoryLabel: 'Saltos',
    unit: 'cm',
    protocol: 'Manos fijadas en las caderas. Flexión de rodillas a 90° e impulso vertical inmediato sin ayuda de brazos.',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'higher_is_better',
    optimalMin: 36.0,
    optimalMax: 44.0,
    description: 'Valora la manifestación elástico-explosiva y reclutamiento neuromuscular sin balanceo de brazos.',
    equipment: 'Plataforma de contacto (ChronoJump / Optojump) o transductor de posición',
  },
  {
    id: 'jump_abalakov',
    name: 'Salto Abalakov (Brazos Libres)',
    category: 'saltos',
    categoryLabel: 'Saltos',
    unit: 'cm',
    protocol: 'Contramovimiento con oscilación y ayuda libre de brazos para maximizar la altura del salto vertical.',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'higher_is_better',
    optimalMin: 41.0,
    optimalMax: 50.0,
    description: 'Mide la coordinación intermuscular y transferencia motriz completa del tren superior al salto.',
    equipment: 'Plataforma de salto / Tapiz de contacto',
  },

  // 3. AGILIDAD
  {
    id: 'agility_illinois',
    name: 'Test Illinois de Agilidad',
    category: 'agilidad',
    categoryLabel: 'Agilidad',
    unit: 's',
    protocol: 'Circuito de 10x5m con 4 conos centrales para eslalon. Salida tumbado prono con manos al pecho.',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'lower_is_better',
    optimalMin: 14.8,
    optimalMax: 16.2,
    description: 'Prueba clásica de cambio de dirección, frenadas, aceleraciones y giros con eslalon coordinativo.',
    equipment: '8 conos / Cronómetro digital de precisión / Cinta métrica',
  },
  {
    id: 'agility_5_10_5',
    name: 'Test 5-10-5 (Pro Agility Shuttle)',
    category: 'agilidad',
    categoryLabel: 'Agilidad',
    unit: 's',
    protocol: 'Salida en postura de tres puntos. 5 yardas a la derecha con toque, 10 yardas a la izquierda, 5 yardas vuelta al centro.',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'lower_is_better',
    optimalMin: 4.40,
    optimalMax: 4.85,
    description: 'Mide la velocidad lateral, tiempo de desaceleración y empuje excéntrico de piernas.',
    equipment: '3 conos alineados / Líneas reglamentarias',
  },

  // 4. FUERZA
  {
    id: 'strength_isometric',
    name: 'Fuerza Máxima (Dinamometría Isométrica)',
    category: 'fuerza',
    categoryLabel: 'Fuerza',
    unit: 'kg',
    protocol: 'Tirón isométrico a mitad de muslo (IMTP) mantenido 5 segundos con registro del pico de fuerza pico.',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'higher_is_better',
    optimalMin: 110.0,
    optimalMax: 160.0,
    description: 'Pico de producción de fuerza máxima sin fatiga metabólica ni riesgo articular.',
    equipment: 'Dinamómetro digital con celda de carga homologada',
  },
  {
    id: 'strength_submax_1rm',
    name: 'Fuerza Submáxima (1RM Estimado Sentadilla)',
    category: 'fuerza',
    categoryLabel: 'Fuerza',
    unit: 'kg',
    protocol: 'Test submáximo de 3 a 5 repeticiones calculando el 1RM relativo mediante la fórmula de Brzycki.',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'higher_is_better',
    optimalMin: 85.0,
    optimalMax: 125.0,
    description: 'Capacidad de fuerza dinámica máxima transferible a los duelos corporales y golpeo de balón.',
    equipment: 'Jaula de potencia / Barra olímpica calibrada',
  },

  // 5. ANTROPOMETRÍA
  {
    id: 'anthropometry_height',
    name: 'Talla / Altura',
    category: 'antropometria',
    categoryLabel: 'Antropometría',
    unit: 'cm',
    protocol: 'Plano de Frankfort horizontal. Descalzo, talones juntos y respiración profunda inspiratoria.',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'optimal_range',
    optimalMin: 165.0,
    optimalMax: 190.0,
    description: 'Estatura corporal para seguimiento de pico de crecimiento (PHV) en categorías formativas.',
    equipment: 'Estadiómetro de pared Seca 206',
  },
  {
    id: 'anthropometry_weight',
    name: 'Peso Corporal',
    category: 'antropometria',
    categoryLabel: 'Antropometría',
    unit: 'kg',
    protocol: 'En ayunas o pre-entrenamiento con ropa deportiva ligera y vejiga vacía.',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'optimal_range',
    optimalMin: 60.0,
    optimalMax: 82.0,
    description: 'Masa corporal total para cálculo de carga metabólica e índice de masa corporal.',
    equipment: 'Báscula médica Seca 877 (precisión 100g)',
  },
  {
    id: 'anthropometry_fat_pct',
    name: 'Porcentaje Graso (% Grasa)',
    category: 'antropometria',
    categoryLabel: 'Antropometría',
    unit: '%',
    protocol: 'Protocolo ISAK de 4 pliegues cutáneos (tríceps, subescapular, suprailíaco y abdominal) o bioimpedancia tetrapolar.',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'lower_is_better',
    optimalMin: 9.5,
    optimalMax: 13.5,
    description: 'Composición corporal para control del estado de forma y prevención de sobrecargas articulares.',
    equipment: 'Plicómetro Harpenden / Bioimpedanciómetro InBody',
  },
  {
    id: 'anthropometry_bmi',
    name: 'Índice de Masa Corporal (IMC)',
    category: 'antropometria',
    categoryLabel: 'Antropometría',
    unit: 'kg/m²',
    protocol: 'Cálculo algorítmico derivado: Peso (kg) / [Talla (m)]².',
    evaluatorDefault: 'Joaquín (Preparador Físico)',
    orientation: 'optimal_range',
    optimalMin: 20.5,
    optimalMax: 24.5,
    description: 'Relación peso-estatura estándar orientativa para futbolistas federados.',
    equipment: 'Fórmula estandarizada OMS / Software interno',
  },
];

export interface PlayerPhysicalTestRecord {
  id: string;
  playerId: string;
  playerName: string;
  date: string; // YYYY-MM-DD
  testId: string;
  testName: string;
  category: PhysicalTestCategory;
  value: number;
  unit: string;
  protocol: string;
  evaluator: string;
  notes?: string | null;
  previousValue?: number | null;
  percentageChange?: number | null;
}

export interface PlayerPhysicalEvolutionSummary {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  category: string;
  canonicalPosition: string;
  latestTests: Record<string, {
    value: number;
    unit: string;
    date: string;
    evaluator: string;
    previousValue?: number | null;
    changePct?: number | null;
    rating: 'optimo' | 'adecuado' | 'mejorable';
  }>;
  testsCount: number;
  lastEvaluationDate: string | null;
}
