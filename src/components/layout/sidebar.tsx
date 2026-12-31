"use client"

import React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { NotificationBell } from "@/components/features/notifications/NotificationBell"
import { switchActiveRoleAction } from "@/app/actions/club-actions"
import { ImpersonationModal } from "@/components/admin/ImpersonationModal"
import {
  LayoutDashboard,
  CalendarDays,
  Trophy,
  Users,
  ClipboardCheck,
  BarChart3,
  Wallet,
  Target,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Shield,
  ChevronDown,
  MessageSquare,
  Activity,
  AlertTriangle,
  Shirt,
  Database,
  User,
  Swords,
  Brain,
  Globe,
  Timer,
  FolderOpen,
  UserPlus,
  BookOpen,
  Layers,
  Compass,
  LineChart,
  ClipboardList,
  Building2,
  Sliders,
  Landmark,
  Bell,
  Eye
} from "lucide-react"

const IconMap: Record<string, React.ComponentType<any>> = {
  Home: LayoutDashboard,
  Users: Users,
  Shield: Shield,
  Swords: Swords,
  Calendar: CalendarDays,
  BarChart3: BarChart3,
  AlertTriangle: AlertTriangle,
  Database: Database,
  User: User,
  Target: Target,
  Settings: Settings,
  Wallet: Wallet,
  Brain: Brain,
  Globe: Globe,
  Timer: Timer,
  FolderOpen: FolderOpen,
  BookOpen: BookOpen,
  Layers: Layers,
  Compass: Compass,
  LineChart: LineChart,
  ClipboardList: ClipboardList,
  MessageSquare: MessageSquare,
  Shirt: Shirt,
  Activity: Activity,
  Building2: Building2,
  Sliders: Sliders,
  UserPlus: UserPlus,
  Landmark: Landmark,
  Bell: Bell
}
import { cn } from "@/lib/utils"
import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase/client"
import { EditClubModal } from "@/components/features/admin/EditClubModal"

type NavItem = {
  name: string;
  href: string;
  icon: React.ComponentType<any>;
  children?: NavItem[];
  action?: 'logout';
  category?: string;
};

type NavGroup = {
  label: string;
  items: NavItem[];
};

import { SYSTEM_MODULES } from "@/lib/roles-config"
import { useSeason } from "@/components/providers/SeasonProvider"

export function Sidebar({ signOutAction }: { signOutAction?: any }) {
  const { selectedSeason, activeSeason, isViewingHistorical } = useSeason();
  const pathname = usePathname()
  const router = useRouter()
  const [collapsed, setCollapsed] = useState(false)
  const [userRole, setUserRole] = useState<string | null>(null)
  const [availableRoles, setAvailableRoles] = useState<string[]>([])
  const [clubInfo, setClubInfo] = useState<{id: string, name: string, logo_url: string | null} | null>(null)
  const [equipos, setEquipos] = useState<any[]>([])
  const [linkedPlayers, setLinkedPlayers] = useState<any[]>([])
  const [showTeamDropdown, setShowTeamDropdown] = useState(false)
  const [showEditClub, setShowEditClub] = useState(false)
  const [showImpersonateModal, setShowImpersonateModal] = useState(false)
  const [globalNavItems, setGlobalNavItems] = useState<NavItem[]>([])
  const [hasGlobalClubAccess, setHasGlobalClubAccess] = useState(false)

  // SÓLO los administradores ven el fondo oscuro y el menú especial
  const isAdmin = userRole === "admin" || userRole === "superadmin";
  const isCoach = userRole === 'coach' || userRole === 'entrenador' || userRole === 'delegado' || userRole === 'preparador_fisico';

  // Detect active team context from URL (/dashboard/e/[teamId] or /dashboard/equipos/[teamId])
  const match = pathname.match(/^\/dashboard\/(?:e|equipos)\/([a-zA-Z0-9-]+)/)
  const potentialTeamId = match ? match[1] : null
  const activeTeam = equipos.find(e => e.id === potentialTeamId)
  const activeTeamId = activeTeam ? activeTeam.id : null

  // Detect active family player context
  const familyMatch = pathname.match(/^\/dashboard\/family\/e\/([a-zA-Z0-9-]+)/)
  const activeFamilyPlayerId = familyMatch ? familyMatch[1] : null
  
  // Si no hay jugador activo en la URL, mostrar el primero por defecto en el panel superior en lugar de "Mi Panel Familiar"
  const activeFamilyPlayer = linkedPlayers.find(lp => lp.player_id === activeFamilyPlayerId) || (linkedPlayers.length > 0 ? linkedPlayers[0] : null)

  useEffect(() => {
    let isCancelled = false
    const supabaseClient = createClient()

    const fetchData = async () => {
      const { data: { user } } = await supabaseClient.auth.getUser()
      if (user && !isCancelled) {
        const { data: profile } = await supabaseClient
          .from("profiles")
          .select("role, roles, club_id")
          .eq("id", user.id)
          .single()
          
        if (profile && !isCancelled) {
          setUserRole(profile.role)
          setAvailableRoles(profile.roles && profile.roles.length > 0 ? profile.roles : [profile.role || 'usuario'])
          
          if (profile.club_id) {
            const { data: club } = await supabaseClient
              .from("clubs")
              .select("id, name, logo_url")
              .eq("id", profile.club_id)
              .single()
              
            if (club && !isCancelled) setClubInfo({ id: club.id, name: club.name, logo_url: club.logo_url })

            // Fetch equipos strictly for the active/selected season (never past 25/26 unless in archive)
            if (profile.role === 'admin' || profile.role === 'coordinador' || profile.role === 'coach' || profile.role === 'entrenador' || profile.role === 'delegado' || profile.role === 'preparador_fisico') {
              let query = supabaseClient.from('teams').select("id, name, category, season_id").eq("club_id", profile.club_id)
              const effectiveSeasonId = selectedSeason?.id || activeSeason?.id
              if (effectiveSeasonId && effectiveSeasonId !== "584f508a-fc1a-4339-b5b2-4296ffde2f4c") {
                query = query.eq("season_id", effectiveSeasonId)
              } else {
                query = query.neq("season_id", "584f508a-fc1a-4339-b5b2-4296ffde2f4c").eq("season_id", "663ed6ef-1dab-4350-9489-ed50f9e9ac15")
              }
              query = query.order("name")

              if (profile.role === 'coach' || profile.role === 'entrenador' || profile.role === 'delegado' || profile.role === 'preparador_fisico') {
                const { data: coachTeams } = await supabaseClient.from('team_coaches').select('team_id').eq('profile_id', user.id);
                const teamIds = coachTeams?.map(ct => ct.team_id) || [];
                if (teamIds.length > 0) {
                  query = query.or(`coach_id.eq.${user.id},id.in.(${teamIds.join(',')})`);
                } else {
                  query = query.eq('coach_id', user.id);
                }
              }
              const { data: eqData } = await query
              if (eqData && !isCancelled) setEquipos(eqData)
            } else {
              if (!isCancelled) setEquipos([])
            }

            if (profile.role === 'jugador') {
              const { data: playerRec } = await supabaseClient
                .from('players')
                .select('id, first_name, last_name, status, teams(id, name, season_id)')
                .eq('user_auth_id', user.id)
                .neq('status', 'inactive')
                .maybeSingle()

              const playerTeam = (Array.isArray(playerRec?.teams) ? playerRec?.teams[0] : playerRec?.teams) as any
              if (playerRec && playerTeam?.season_id !== '584f508a-fc1a-4339-b5b2-4296ffde2f4c' && !isCancelled) {
                setLinkedPlayers([{
                  player_id: playerRec.id,
                  players: {
                    first_name: playerRec.first_name,
                    last_name: playerRec.last_name,
                    status: playerRec.status,
                    teams: playerRec.teams
                  }
                }])
              } else {
                const { data: tutors } = await supabaseClient
                  .from('player_tutors')
                  .select('player_id, players(first_name, last_name, status, teams(id, name, season_id))')
                  .eq('tutor_id', user.id)
                
                if (tutors && !isCancelled) {
                  const activeTutors = tutors.filter((t: any) => t.players?.status !== 'inactive' && t.players?.teams?.season_id !== '584f508a-fc1a-4339-b5b2-4296ffde2f4c')
                  setLinkedPlayers(activeTutors)
                }
              }
            } else {
              const { data: tutors } = await supabaseClient
                .from('player_tutors')
                .select('player_id, players(first_name, last_name, status, teams(id, name, season_id))')
                .eq('tutor_id', user.id)
              
              if (tutors && !isCancelled) {
                const activeTutors = tutors.filter((t: any) => t.players?.status !== 'inactive' && t.players?.teams?.season_id !== '584f508a-fc1a-4339-b5b2-4296ffde2f4c')
                setLinkedPlayers(activeTutors)
              }
            }

            // Fetch dynamic navigation
            const allUserRoles = Array.from(new Set([profile.role, ...(profile.roles || [])].filter(Boolean)));
            const isAdminUser = allUserRoles.some((r: string) => ['admin', 'superadmin', 'administrador', 'admin_club'].includes(r));
            const isCoachUser = allUserRoles.some((r: string) => ['coach', 'entrenador', 'delegado', 'preparador_fisico'].includes(r));

            const navLookupRoles =
              allUserRoles.includes('coach') && !allUserRoles.includes('entrenador')
                ? [...allUserRoles, 'entrenador']
                : allUserRoles;

            const { data: navData } = await supabaseClient
              .from('role_navigation')
              .select(`nav_id, app_navigation(id, label, path, icon_name, sort_order)`)
              .in('role', navLookupRoles);
            
            const userHasGlobalPerm = isAdminUser || (navData && navData.some((n: any) => n.nav_id === 'global_club' || n.app_navigation?.id === 'global_club' || n.app_navigation?.path === '/dashboard/global-club'));
            if (!isCancelled) setHasGlobalClubAccess(!!userHasGlobalPerm);

            if (navData && !isCancelled) {
               const parsedNavs = navData
                 .filter((n: any) => {
                   if (!n.app_navigation) return false;
                   if (isCoachUser && !userHasGlobalPerm && (n.nav_id === 'global_club' || n.app_navigation.id === 'global_club' || n.app_navigation.path === '/dashboard/global-club')) {
                     return false;
                   }
                   return true;
                 })
                 .map((n: any) => {
                   const sysMod = SYSTEM_MODULES.find(m => m.id === n.nav_id || m.id === n.app_navigation.id || m.path === n.app_navigation.path);
                   return {
                     name: n.app_navigation.label,
                     href: n.app_navigation.path,
                     icon: IconMap[n.app_navigation.icon_name] || LayoutDashboard,
                     sortOrder: n.app_navigation.sort_order,
                     category: sysMod?.category || "General / Club"
                   };
                 })
                 .sort((a, b) => a.sortOrder - b.sortOrder);
               
               setGlobalNavItems(parsedNavs);
            }
          } else {
            if (!isCancelled) setClubInfo({ id: "", name: "Sin Club", logo_url: null })
          }
        }
      }
    }
    fetchData()
    return () => { isCancelled = true }
  }, [selectedSeason?.id, activeSeason?.id])

  // Effect to handle Admin impersonation of Family View
  useEffect(() => {
    if (!activeFamilyPlayerId) return
    let isCancelled = false
    const supabaseClient = createClient()

    const fetchSpecificPlayer = async () => {
      const { data: specificPlayer } = await supabaseClient
        .from('players')
        .select('id, first_name, last_name, status, teams(id, name)')
        .eq('id', activeFamilyPlayerId)
        .single()
        
      if (!isCancelled && specificPlayer && specificPlayer.status !== 'inactive') {
        setLinkedPlayers(prev => {
          if (prev.some(p => p.player_id === specificPlayer.id)) return prev
          return [...prev, { player_id: specificPlayer.id, players: specificPlayer }]
        })
      }
    }
    fetchSpecificPlayer()
    return () => { isCancelled = true }
  }, [activeFamilyPlayerId])

  const isActive = (href: string) => {
    if (href === "/dashboard" || href === "/admin/configuracion" || href === "#") {
      return pathname === href
    }
    return pathname === href || pathname.startsWith(href + "/")
  }

  let navGroups: NavGroup[] = []

  // Utility to find the correct href from the database (so we don't break existing working links)
  const getHref = (searchName: string, defaultHref: string) => {
    const item = globalNavItems.find(n => n.name.toLowerCase() === searchName.toLowerCase());
    return item ? item.href : defaultHref;
  };

  if (isAdmin) {
    navGroups = [
      {
        label: "GENERAL/CLUB",
        items: [
          { name: "CENTRO DE CONTROL", href: "/admin/inicio", icon: LayoutDashboard },
          { name: "Miembros", href: getHref("Directorio", "/dashboard/club/miembros"), icon: Users },
          { name: "Equipos", href: "/dashboard/equipos", icon: Shield },
          { name: "Partidos", href: getHref("Partidos", "/admin/partidos"), icon: Trophy },
          { name: "Eventos", href: getHref("Eventos", "/dashboard/events"), icon: CalendarDays },
          { name: "Mensajes", href: "/dashboard/mensajes", icon: MessageSquare },
          { name: "Estadísticas", href: "/dashboard/club/estadisticas", icon: BarChart3 },
          { name: "Disciplina", href: getHref("Disciplina", "/dashboard/matches?view=disciplina"), icon: AlertTriangle },
          { name: "Banco de Tareas", href: getHref("Banco de Tareas", "/dashboard/exercises"), icon: Target },
          { name: "Utillería", href: "/dashboard/utilleria", icon: Shirt },
        ]
      },

      {
        label: "METODOLOGÍA",
        items: [
          { name: "Dashboard Metodológico", href: "/admin/metodologia", icon: Brain },
          { name: "Centro Operativo", href: "/admin/metodologia/operativa", icon: Activity },
          { name: "Dirección Deportiva", href: "/admin/metodologia/direccion", icon: Building2 },
          { name: "Simulación & Escenarios", href: "/admin/metodologia/simulador", icon: Sliders },
          { name: "Planificación", href: "/admin/metodologia/planificacion", icon: Layers },
          { name: "Biblioteca", href: "/admin/metodologia/biblioteca", icon: BookOpen },
          { name: "Currículo y Principios", href: "/admin/metodologia/curriculo", icon: Compass },
          { name: "Evaluación", href: "/admin/metodologia/evaluacion", icon: LineChart },
          { name: "Jugadores", href: "/admin/metodologia/jugadores", icon: Users },
        ]
      },

      {
        label: "GESTION",
        items: [
          { name: "Tesorería", href: "/dashboard/treasury", icon: Wallet },
          { name: "Secretaría", href: "/admin/secretaria", icon: FolderOpen },
          { name: "Auditoría RGPD", href: "/dashboard/gestion/auditoria-rgpd", icon: Shield },
          { name: "Configuración del Club", href: "/admin/configuracion", icon: Landmark },
          { name: "Políticas Notificaciones", href: "/admin/configuracion/notificaciones", icon: Bell },
          { name: "Configuracion de roles", href: "/admin/configuracion/roles", icon: Shield },
          { name: "Temporadas", href: "/admin/temporadas", icon: Timer },
          { name: "Archivo Histórico", href: "/dashboard/archivo", icon: Database },
          { name: "Calendario FFCV", href: "/admin/calendario-ffcv", icon: Database },
        ]
      },
      {
        label: "INTELIGENIA ARTIFICIAL & API",
        items: [
          { name: "Informes IA", href: "/admin/informes-ia", icon: Brain },
          { name: "FFCV/NOVANET", href: "/admin/ffcv-api", icon: Globe },
        ]
      },
      {
        label: "SISTEMA",
        items: [
          { name: "Privacidad y RGPD", href: "/dashboard/privacidad", icon: Shield },
          { name: "Ajustes de Perfil", href: "/dashboard/mi-perfil", icon: Settings },
          { name: "Cerrar sesión", href: "#", icon: LogOut, action: 'logout' }
        ]
      }
    ];
  } else if (activeTeamId) {
    // TEAM CONTEXT
    navGroups = [
      {
        label: `Gestión: ${activeTeam?.name || 'Equipo'}`,
        items: [
          { name: "Plantilla",    href: `/dashboard/equipos/${activeTeamId}/plantilla`, icon: Users },
          { name: "Partidos",     href: `/dashboard/equipos/${activeTeamId}/partidos`, icon: Trophy },
          { name: "Disciplina",   href: `/dashboard/equipos/${activeTeamId}/partidos?view=disciplina`, icon: Shield },
          { name: "Eventos",   href: `/dashboard/equipos/${activeTeamId}/calendario`, icon: CalendarDays },
          { name: "Asistencia",   href: `/dashboard/equipos/${activeTeamId}/asistencia`, icon: ClipboardCheck },
          { name: "Rendimiento",  href: `/dashboard/equipos/${activeTeamId}/rendimiento`, icon: Activity },
          { name: "Estadísticas", href: `/dashboard/equipos/${activeTeamId}/estadisticas`, icon: BarChart3 },
          { name: "Entrenamientos", href: `/dashboard/equipos/${activeTeamId}/entrenamientos`, icon: Target },
          { name: "Banco de Tareas", href: `/dashboard/equipos/${activeTeamId}/banco-tareas`, icon: Target },
          { name: "Mensajes",     href: `/dashboard/equipos/${activeTeamId}/mensajes`, icon: MessageSquare },
        ],
      },
      {
        label: "Volver",
        items: [
          { 
            name: isCoach ? "Mis Equipos" : "Global Club",  
            href: isCoach ? `/dashboard/mis-equipos` : `/dashboard`, 
            icon: LayoutDashboard 
          },
          { name: "En directo", href: "/live", icon: Trophy },
          { name: "Privacidad y RGPD", href: "/dashboard/privacidad", icon: Shield },
          { name: "Ajustes", href: "/dashboard/mi-perfil", icon: Settings },
          { name: "Cerrar sesión", href: "#", icon: LogOut, action: 'logout' }
        ]
      }
    ]
  } else if (activeFamilyPlayerId && activeFamilyPlayer) {
    // FAMILY PLAYER CONTEXT
    const hasTeam = !!activeFamilyPlayer.players?.teams?.name;
    const teamItems = hasTeam ? [
      { name: "Plantilla",    href: `/dashboard/family/e/${activeFamilyPlayerId}/plantilla`, icon: Users },
      { name: "Partidos",     href: `/dashboard/family/e/${activeFamilyPlayerId}/partidos`, icon: Trophy },
      { name: "Eventos",      href: `/dashboard/family/e/${activeFamilyPlayerId}/eventos`, icon: CalendarDays },
      { name: "Entrenamientos", href: `/dashboard/family/e/${activeFamilyPlayerId}/entrenamientos`, icon: Target },
      { name: "Asistencia",   href: `/dashboard/family/e/${activeFamilyPlayerId}/asistencia`, icon: ClipboardCheck },
    ] : [];

    navGroups = [
      {
        label: hasTeam ? `Mi Equipo: ${activeFamilyPlayer.players.teams.name}` : 'Sin equipo',
        items: [
          ...teamItems,
          { name: "Mi Rendimiento", href: `/dashboard/family/e/${activeFamilyPlayerId}/rendimiento`, icon: Activity },
          { name: "Mensajes",     href: `/dashboard/family/e/${activeFamilyPlayerId}/mensajes`, icon: MessageSquare },
          { name: "Equipación/Ropa", href: `/dashboard/family/e/${activeFamilyPlayerId}/ropa`, icon: Shirt },
          { name: "Ficha Técnica",href: `/dashboard/family/e/${activeFamilyPlayerId}/ficha`, icon: User },
          { name: "Mi Perfil",    href: `/dashboard/family/e/${activeFamilyPlayerId}/perfil`, icon: User },
          { name: "Privacidad y RGPD", href: "/dashboard/privacidad", icon: Shield },
          { name: "Añadir Jugador", href: "/dashboard/family/nuevo-jugador", icon: UserPlus },
        ],
      },
      {
        label: "TEAMS CLUB",
        items: [
          { name: "En directo", href: "/live", icon: Trophy },
          { name: "Ajustes", href: `/dashboard/family/e/${activeFamilyPlayerId}/ajustes`, icon: Settings },
          { name: "Cerrar sesión", href: "#", icon: LogOut, action: 'logout' }
        ]
      }
    ]
  } else {
    // GLOBAL CONTEXT
    
    // Add "Mis Equipos" for coaches if not present
    const hasMisEquipos = globalNavItems.some(n => 
      n.name.toLowerCase() === "mis equipos" || 
      n.href === "/dashboard/equipos" || 
      n.href === "/dashboard/mis-equipos"
    );
    
    const allRoles = Array.from(new Set([userRole, ...(availableRoles || [])])).filter(Boolean);
    const isTreasuryAuthorized = allRoles.some((r: any) => ['admin', 'superadmin', 'administrador', 'admin_club', 'tesorero', 'tesoreria'].includes(r));
    const isSuperAdmin = allRoles.some((r: any) => ['admin', 'superadmin', 'administrador', 'admin_club'].includes(r));
    const isAdminAreaAuthorized = allRoles.some((r: any) => ['admin', 'superadmin', 'administrador', 'admin_club', 'coordinador', 'metodologo', 'secretario', 'secretaria'].includes(r));
    const isClinicalStaff = allRoles.some((r: any) => ['fisio', 'medico'].includes(String(r).toLowerCase().trim()));
    const isClinicalOnly = isClinicalStaff && !isSuperAdmin && !isAdminAreaAuthorized;
    const isPlayerOrFamily = userRole === 'jugador' || userRole === 'tutor' || userRole === 'familiar' || userRole === 'family' || userRole === 'familia';

    const filteredNavItems = globalNavItems.filter(n => {
      // 0. Personal clínico (fisio/medico) con rol base utillero: no mostrar Utillería por defecto
      if (isClinicalOnly && n.href === "/dashboard/utilleria") {
        return false;
      }
      // 0b. Salud Clínica: mantener completamente oculto mientras no se autorice su activación (fail-closed)
      if (n.href.startsWith("/dashboard/salud")) {
        return false;
      }
      // 1. Tesorería: SÓLO para administradores y tesoreros
      if ((n.name.toLowerCase() === "tesorería" || n.href.includes("/treasury")) && !isTreasuryAuthorized) {
        return false;
      }
      // 2. Configuración del Club, Roles y Temporadas: SÓLO para administradores generales
      if ((n.href.includes("/admin/configuracion") || n.href.includes("/admin/temporadas")) && !isSuperAdmin) {
        return false;
      }
      // 3. Rutas /admin/* generales: SÓLO para staff directivo/técnico autorizado
      if (n.href.startsWith("/admin/") && !isAdminAreaAuthorized) {
        return false;
      }
      // 4. Directorio y miembros: restringido para jugadores y familias
      if (isPlayerOrFamily && (n.name.toLowerCase() === "directorio" || n.href.includes("/club/miembros"))) {
        return false;
      }
      // 5. Restricción adicional para jugadores y familias:
      // Nunca mostrar módulos de gestión técnica o transversal del club
      if (isPlayerOrFamily && (
        n.href === "/dashboard/equipos" || 
        n.href === "/dashboard/exercises" || 
        n.href.includes("/dashboard/rendimiento") ||
        n.href.includes("/dashboard/club/estadisticas")
      )) {
        return false;
      }
      return true;
    });
    
    // Group items by category
    const categoryOrder = [
      "General / Club",
      "Metodología",
      "Gestión y Finanzas",
      "IA y Conexiones",
      "Personal"
    ];

    const itemsByCategory: Record<string, NavItem[]> = {};

    filteredNavItems.forEach(item => {
      const cat = item.category || "General / Club";
      if (!itemsByCategory[cat]) {
        itemsByCategory[cat] = [];
      }
      itemsByCategory[cat].push(item);
    });

    if (isCoach && !hasMisEquipos) {
      if (!itemsByCategory["General / Club"]) itemsByCategory["General / Club"] = [];
      itemsByCategory["General / Club"].push({ name: "Mis Equipos", href: "/dashboard/mis-equipos", icon: Shield });
    }

    navGroups = [];

    // Add ordered known categories first
    categoryOrder.forEach(cat => {
      if (itemsByCategory[cat] && itemsByCategory[cat].length > 0) {
        navGroups.push({
          label: cat,
          items: itemsByCategory[cat]
        });
      }
    });

    // Add any other categories that might exist
    Object.keys(itemsByCategory).forEach(cat => {
      if (!categoryOrder.includes(cat) && itemsByCategory[cat].length > 0) {
        navGroups.push({
          label: cat,
          items: itemsByCategory[cat]
        });
      }
    });

    // Fallback if no categories or empty
    if (navGroups.length === 0) {
      navGroups.push({
        label: "General / Club",
        items: []
      });
    }

    // Always add Sistema at the bottom
    const systemItems: NavItem[] = [];
    if (userRole === 'tutor' || userRole === 'familia' || userRole === 'family' || userRole === 'jugador') {
      systemItems.push({ name: "Tutorial Inscripción", href: "/tutorial-inscripcion", icon: BookOpen });
    }
    systemItems.push(
      { name: "Privacidad y RGPD", href: "/dashboard/privacidad", icon: Shield },
      { name: "Ajustes", href: "/dashboard/mi-perfil", icon: Settings },
      { name: "Cerrar sesión", href: "#", icon: LogOut, action: 'logout' as const }
    );

    navGroups.push({
      label: "SISTEMA",
      items: systemItems
    });

    // Provide the link for metodologo to access the ERP
    if (userRole === 'metodologo') {
      navGroups.push({
        label: "Administración",
        items: [
          { name: "Super Admin ERP", href: "/admin", icon: Settings },
        ]
      })
    }
  }

  return (

    <>
    <aside
      className={cn(
        "flex flex-col transition-all duration-300 ease-in-out shrink-0 h-full",
        isAdmin ? "bg-slate-900 border-r border-slate-800 text-slate-300" : "bg-white border-r border-gray-100 text-slate-700",
        collapsed ? "w-[68px]" : "w-64"
      )}
    >
      {/* ── Brand ──────────────────────────────── */}
      <div
        className={cn(
          "min-h-[84px] py-2 flex items-center justify-between overflow-hidden shrink-0",
          isAdmin ? "border-b border-slate-800 cursor-pointer hover:bg-slate-800/10 transition-colors" : "border-b border-gray-100",
          collapsed ? "justify-center" : "px-3"
        )}
        onClick={() => {
          if (isAdmin && clubInfo) setShowEditClub(true);
        }}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-16 h-16 rounded-xl bg-white flex items-center justify-center shrink-0 overflow-hidden p-0.5 shadow-sm border border-slate-200">
            {clubInfo?.logo_url ? (
              <img src={clubInfo.logo_url} alt="Escudo" className="w-full h-full object-contain p-0" />
            ) : (
              <Shield size={36} className="text-slate-400" />
            )}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1 flex flex-col justify-center">
              {clubInfo ? (
                <>
                  <div className={cn("text-[12px] font-extrabold leading-tight uppercase tracking-tight flex flex-col", isAdmin ? "text-slate-100" : "text-slate-900")}>
                    {clubInfo.name.split(' ').map((word, i) => (
                      <span key={i} className="block leading-none py-[1px]">{word}</span>
                    ))}
                  </div>
                  <p className={cn("text-[10px] font-semibold tracking-wide uppercase mt-1 flex items-center gap-1.5 whitespace-nowrap", isViewingHistorical ? "text-amber-400 font-extrabold" : (isAdmin ? "text-slate-400" : "text-gray-400"))}>
                    <span>{selectedSeason?.name ? (selectedSeason.name.toLowerCase().startsWith('temp') ? selectedSeason.name : `Temporada ${selectedSeason.name}`) : 'Temporada 26/27'}</span>
                    {isViewingHistorical && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[9px] font-black uppercase tracking-wider shrink-0">
                        🔒 Histórica
                      </span>
                    )}
                  </p>
                </>
              ) : (
                <span className="text-[12px] text-gray-400">Cargando...</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Modo Simulación (Ver como otro Usuario) ────── */}
      {isAdmin && !collapsed && (
        <div className="px-4 py-2.5 border-b border-slate-800">
          <button
            onClick={() => setShowImpersonateModal(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-indigo-400" />
            <span>Ver como otro Usuario</span>
          </button>
        </div>
      )}

      {/* ── Role Switcher ──────────────────────────────── */}
      {!collapsed && availableRoles.length > 1 && (
        <div className={cn("px-4 py-3", isAdmin ? "border-b border-slate-800" : "border-b border-gray-100")}>
          <div className="flex flex-col items-start min-w-0">
            <span className={cn("text-[10px] font-semibold uppercase tracking-wider block mb-1", isAdmin ? "text-slate-400" : "text-gray-500")}>Rol Activo</span>
            <select 
              value={userRole || ''}
              onChange={async (e) => {
                const newRole = e.target.value;
                if (newRole && newRole !== userRole) {
                  setUserRole(newRole); // Update state immediately to prevent hook mismatch
                  const res = await switchActiveRoleAction(newRole);
                  if (res.success) {
                    let targetUrl = '/dashboard';
                    if (newRole === 'admin' || newRole === 'superadmin') {
                      targetUrl = '/admin/inicio';
                    } else if (newRole === 'coordinador' || newRole === 'coordinador_general') {
                      targetUrl = '/admin/coordinador';
                    } else if (newRole === 'metodologo' || newRole === 'metodologia') {
                      targetUrl = '/admin/metodologia';
                    } else if (newRole === 'utillero') {
                      targetUrl = '/dashboard/utilleria';
                    } else if (newRole === 'coach' || newRole === 'entrenador' || newRole === 'delegado' || newRole === 'preparador_fisico') {
                      targetUrl = '/dashboard/mis-equipos';
                    } else if (newRole === 'tutor' || newRole === 'family' || newRole === 'familia') {
                      if (linkedPlayers && linkedPlayers.length > 0) {
                        const pid = linkedPlayers[0].player_id || linkedPlayers[0].id;
                        targetUrl = `/dashboard/family/e/${pid}/perfil`;
                      } else {
                        targetUrl = '/dashboard/family';
                      }
                    } else if (newRole === 'jugador') {
                      if (linkedPlayers && linkedPlayers.length > 0) {
                        const pid = linkedPlayers[0].player_id || linkedPlayers[0].id;
                        targetUrl = `/dashboard/family/e/${pid}/perfil`;
                      } else {
                        targetUrl = '/dashboard';
                      }
                    } else {
                      targetUrl = '/dashboard/mi-perfil';
                    }
                    window.location.href = targetUrl;
                  } else {
                    alert('Error al cambiar de rol: ' + res.error);
                  }
                }
              }}
              className={cn(
                "w-full text-xs font-bold rounded-lg px-2.5 py-1.5 outline-none border cursor-pointer capitalize transition-all",
                isAdmin 
                  ? "bg-slate-800 border-slate-700 text-slate-200 focus:border-slate-500" 
                  : "bg-gray-50 border-gray-200 text-slate-800 focus:border-blue-500 focus:bg-white"
              )}
            >
              {availableRoles.map(role => (
                <option key={role} value={role} className={isAdmin ? "bg-slate-800 text-slate-200" : "bg-white text-slate-800"}>
                  {role === 'admin' ? 'Admin' : role === 'coach' || role === 'entrenador' ? 'Entrenador' : role === 'coordinador' ? 'Coordinador' : role === 'jugador' ? 'Jugador' : role === 'tutor' ? 'Padre/Madre/Tutor' : role}
                </option>
              ))}
            </select>
            {['admin', 'superadmin'].includes(userRole || '') && (
              <button
                type="button"
                onClick={() => setShowImpersonateModal(true)}
                className="w-full mt-2 flex items-center justify-center gap-1.5 px-2.5 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-300 rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-blue-400" />
                <span>Ver como otro usuario</span>
              </button>
            )}
          </div>
        </div>
      )}



      {/* ── Context Selector ──────────────────────────────── */}
      {!collapsed && !isAdmin && (equipos.length > 0 || linkedPlayers.length > 0) && (
        <div className={cn("relative px-4 py-3", isAdmin ? "border-b border-slate-800" : "border-b border-gray-100")}>
          <button 
            onClick={() => setShowTeamDropdown(!showTeamDropdown)}
            className={cn("w-full flex items-center justify-between rounded-md px-3 py-2 transition-colors", isAdmin ? "bg-slate-800 hover:bg-slate-700 border border-slate-700" : "bg-gray-50 hover:bg-gray-100 border border-gray-200")}
          >
            <div className="flex flex-col items-start min-w-0">
              <span className={cn("text-[10px] font-semibold uppercase tracking-wider", isAdmin ? "text-slate-400" : "text-gray-500")}>Contexto Actual</span>
              <span className={cn("text-sm font-bold truncate", isAdmin ? "text-slate-100" : "text-slate-900")}>
                {activeFamilyPlayerId && activeFamilyPlayer ? 
                  `${activeFamilyPlayer.players?.teams?.name || 'Equipo'} (${activeFamilyPlayer.players?.first_name})`
                  : (userRole === 'familia' || userRole === 'jugador' || userRole === 'tutor' || userRole === 'family' ? 
                      (activeFamilyPlayer ? `${activeFamilyPlayer.players?.teams?.name || 'Equipo'} (${activeFamilyPlayer.players?.first_name})` : "Área Personal") 
                      : (activeTeam ? activeTeam.name : (isCoach && !hasGlobalClubAccess ? "Mis Equipos" : (pathname.includes('/mis-equipos') ? "Mis Equipos" : "Global Club")))
                    )
                }
              </span>
            </div>
            <ChevronDown size={14} className={cn("transition-transform", isAdmin ? "text-slate-400" : "text-gray-500", showTeamDropdown && "rotate-180")} />
          </button>
          
          {showTeamDropdown && (
            <div className={cn("absolute top-[100%] left-4 right-4 mt-1 rounded-md shadow-lg z-50 max-h-60 overflow-y-auto", isAdmin ? "bg-slate-800 border border-slate-700" : "bg-white border border-gray-200")}>
              {userRole === 'familia' || userRole === 'jugador' || userRole === 'tutor' || userRole === 'family' ? (
                <>
                  {linkedPlayers.map(lp => (
                    <button
                      key={lp.player_id}
                      onClick={() => { 
                        setShowTeamDropdown(false); 
                        const isPlayerRoute = pathname.match(/^\/dashboard\/family\/e\/[^\/]+\/(.+)$/);
                        const subroute = isPlayerRoute ? isPlayerRoute[1] : 'perfil';
                        router.push(`/dashboard/family/e/${lp.player_id}/${subroute}`); 
                      }}
                      className={cn(
                        "w-full text-left px-4 py-2 text-sm transition-colors flex items-center gap-2",
                        activeFamilyPlayerId === lp.player_id ? "text-blue-700 font-bold bg-blue-50/50" : "text-gray-700 font-medium hover:bg-blue-50"
                      )}
                    >
                      <User size={14} className={activeFamilyPlayerId === lp.player_id ? "text-blue-600" : "text-gray-400"} />
                      <span>{lp.players?.first_name} <span className="text-xs text-gray-500">({lp.players?.teams?.name || 'Sin equipo'})</span></span>
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {(!isCoach || hasGlobalClubAccess) && (
                    <button
                      onClick={() => { setShowTeamDropdown(false); router.push("/dashboard/global-club"); }}
                      className={cn(
                        "w-full text-left px-4 py-2 text-sm font-medium transition-colors",
                        isAdmin 
                          ? (!activeTeamId && pathname.includes('/global-club') ? "text-blue-400 bg-slate-700/50 font-bold" : "text-slate-300 hover:bg-slate-700")
                          : (!activeTeamId && pathname.includes('/global-club') ? "text-blue-700 bg-blue-50/50 font-bold" : "text-gray-700 hover:bg-blue-50")
                      )}
                    >
                      🌍 Global Club
                    </button>
                  )}
                  {isCoach && (
                    <button
                      onClick={() => { setShowTeamDropdown(false); router.push("/dashboard/mis-equipos"); }}
                      className={cn(
                        "w-full text-left px-4 py-2 text-sm font-medium transition-colors flex items-center gap-1.5",
                        !activeTeamId && (pathname.includes('/mis-equipos') || (!pathname.includes('/global-club') && !hasGlobalClubAccess))
                          ? "text-blue-700 font-bold bg-blue-50/50" 
                          : "text-gray-700 hover:bg-blue-50"
                      )}
                    >
                      <span>🛡️</span>
                      <span>Mis Equipos</span>
                    </button>
                  )}
                  {equipos.map(eq => (
                    <button
                      key={eq.id}
                      onClick={() => { setShowTeamDropdown(false); router.push(`/dashboard/equipos/${eq.id}/plantilla`); }}
                      className={cn(
                        "w-full text-left px-4 py-2 text-sm transition-colors",
                        isAdmin
                          ? (activeTeamId === eq.id ? "text-blue-400 font-bold bg-slate-700/50" : "text-slate-300 font-medium hover:bg-slate-700")
                          : (activeTeamId === eq.id ? "text-blue-700 font-bold bg-blue-50/50" : "text-gray-700 font-medium hover:bg-blue-50")
                      )}
                    >
                      🛡️ {eq.name}
                    </button>
                  ))}
                  {linkedPlayers.length > 0 && (
                    <>
                      <div className={cn("px-4 py-1.5 text-[10px] font-bold uppercase tracking-wider border-t mt-1", isAdmin ? "text-slate-500 border-slate-700" : "text-gray-400 border-gray-100")}>
                        👪 Área Familiar
                      </div>
                      {linkedPlayers.map(lp => (
                        <button
                          key={lp.player_id}
                          onClick={() => { setShowTeamDropdown(false); router.push(`/dashboard/family/e/${lp.player_id}/plantilla`); }}
                          className={cn(
                            "w-full text-left px-4 py-2 text-sm transition-colors flex items-center gap-2",
                            activeFamilyPlayerId === lp.player_id ? "text-blue-700 font-bold bg-blue-50/50" : "text-gray-700 font-medium hover:bg-blue-50"
                          )}
                        >
                          <User size={14} className={activeFamilyPlayerId === lp.player_id ? "text-blue-600" : "text-gray-400"} />
                          <span>{lp.players?.first_name} <span className="text-xs text-gray-500">({lp.players?.teams?.name || 'Sin equipo'})</span></span>
                        </button>
                      ))}
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Nav ────────────────────────────────── */}
      <nav className="flex-1 overflow-y-auto no-scrollbar py-2 px-2 space-y-2">
        {navGroups.map((group) => {
          if (group.items.length === 0) return null
          
          return (
            <div key={group.label}>
              {!collapsed && (
                <p className={cn("text-[10px] font-bold uppercase tracking-widest px-2 mb-1", isAdmin ? "text-slate-500" : "text-slate-400")}>
                  {group.label}
                </p>
              )}
              {collapsed && (
                <div className={cn("my-1 mx-auto w-4 border-t", isAdmin ? "border-slate-700" : "border-gray-200")} />
              )}
              <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = isActive(item.href)
                    
                    if (item.action === 'logout') {
                      return (
                        <form key={item.name} action={signOutAction}>
                          <button
                            type="submit"
                            title={collapsed ? item.name : undefined}
                            className={cn(
                              "w-full relative flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-[13px] font-semibold transition-all duration-150 group",
                              collapsed && "justify-center",
                              isAdmin ? "text-slate-400 hover:text-red-400 hover:bg-slate-800/50" : "text-slate-500 hover:text-red-600 hover:bg-red-50"
                            )}
                          >
                            <item.icon size={16} className="shrink-0 transition-colors" />
                            {!collapsed && item.name}
                          </button>
                        </form>
                      )
                    }

                    return (
                      <div key={item.name}>
                        <Link
                          href={item.href}
                          title={collapsed ? item.name : undefined}
                          className={cn(
                            "relative flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-[13px] font-semibold transition-all duration-150 group",
                            collapsed && "justify-center",
                            active
                              ? (isAdmin ? "bg-slate-800 text-blue-400 shadow-sm" : "bg-blue-50 text-blue-700 shadow-sm shadow-blue-100/50")
                              : (isAdmin ? "text-slate-400 hover:text-slate-200 hover:bg-slate-800" : "text-slate-700 hover:text-slate-900 hover:bg-gray-100")
                          )}
                        >
                          {/* active indicator bar */}
                          {active && !collapsed && (
                            <span className="absolute -left-2 top-1/2 -translate-y-1/2 h-5 w-1 rounded-r-full bg-blue-600" />
                          )}
                          <item.icon
                            size={16}
                            className={cn(
                              "shrink-0 transition-colors",
                              active
                                ? (isAdmin ? "text-blue-400" : "text-blue-600")
                                : (isAdmin ? "text-slate-500 group-hover:text-slate-300" : "text-slate-400 group-hover:text-slate-600")
                            )}
                          />
                          {!collapsed && item.name}
                        </Link>
                      </div>
                    )
                  })}
              </div>
            </div>
          )
        })}
      </nav>


      {/* ── Collapse Toggle ─────────────────────── */}
      <button
        onClick={() => setCollapsed(!collapsed)}
        className={cn("absolute -right-3.5 top-[56px] z-20 hidden md:flex w-7 h-7 items-center justify-center rounded-full border shadow-sm transition-all hover:scale-105", isAdmin ? "bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-600" : "bg-white border-gray-200 text-gray-400 hover:text-slate-900 hover:border-gray-300")}
      >
        {collapsed
          ? <ChevronRight size={14} />
          : <ChevronLeft  size={14} />
        }
      </button>
    </aside>

    {clubInfo && isAdmin && (
      <EditClubModal 
        open={showEditClub} 
        onClose={() => setShowEditClub(false)} 
        clubId={clubInfo.id}
        currentName={clubInfo.name}
        currentLogoUrl={clubInfo.logo_url}
        onSuccess={() => {
          // Refetch simple club info
          const supabase = createClient();
          supabase.from('clubs').select('id, name, logo_url').eq('id', clubInfo.id).single().then(({data}: {data: any}) => {
            if (data) setClubInfo({ id: data.id, name: data.name, logo_url: data.logo_url });
          });
        }}
      />
    )}

    <ImpersonationModal
      open={showImpersonateModal}
      onOpenChange={setShowImpersonateModal}
    />
    </>
  )
}
