import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LayoutDashboard, 
  Package, 
  MessageSquare, 
  Bell, 
  Search,
  Clock,
  Menu,
  X,
  LogOut,
  Droplets,
  DollarSign,
  TrendingUp,
  Moon,
  Sun,
  Truck,
  User,
  CreditCard,
  Users,
  ShoppingBag,
  History,
  Store,
  ShieldCheck,
  Download,
  BookOpen,
  Settings,
  Database,
  Award,
  PackageCheck
} from 'lucide-react';
import Dashboard from './components/Dashboard';
import Inventory from './components/Inventory';
import Finances from './components/Finances';
import DeliveryRoute from './components/DeliveryRoute';
import Profile from './components/Profile';
import Manual from './components/Manual';
import Attendance from './components/Attendance';
import NotificationHub from './components/NotificationHub';
import QualityLog from './components/QualityLog';
import ClientStatus from './components/ClientStatus';
import SupervisorDashboard from './components/SupervisorDashboard';
import Notifications from './components/Notifications';
import POS from './components/POS';
import CashFloat from './components/CashFloat';
import SalesHistory from './components/SalesHistory';
import SalesHistoryCustomers from './components/SalesHistoryCustomers';
import SalesHistoryEmployees from './components/SalesHistoryEmployees';
import BackupManager from './components/BackupManager';
import BorrowedJugs from './components/BorrowedJugs';
import TransferSales from './components/TransferSales';
import SmartSupabaseButton from './components/SmartSupabaseButton';
import ErrorBoundary from './components/ErrorBoundary';
import AppDialogHost from './components/AppDialogHost';
import { normalizeEmployeeName } from './utils/nameHelper';

import Lobby from './components/Lobby';
import { usePWA } from './hooks/usePWA';

import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from './lib/supabaseClient';

import DriverPermissions, { DEFAULT_DRIVER_MODULES } from './components/DriverPermissions';

type View = 'lobby' | 'dashboard' | 'inventory' | 'finances' | 'route' | 'profile' | 'metrics' | 'sales' | 'customers' | 'settlement' | 'plant_cut' | 'driver_sales' | 'employee_sales' | 'borrowed_jugs' | 'transfer_sales' | 'attendance' | 'quality' | 'client_status' | 'notifications' | 'manual' | 'pos' | 'cash_float' | 'supervisor' | 'supervisor_attendance' | 'supervisor_cash_closure' | 'sales_history' | 'sales_history_customers' | 'sales_history_employees' | 'backup' | 'driver_permissions';

export default function App() {
  const { isInstallable, installApp, requestPermissions } = usePWA();
  const [driverEnabledModules, setDriverEnabledModules] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('qw_driver_enabled_modules');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {}
    return DEFAULT_DRIVER_MODULES;
  });
  const [activeView, setActiveView] = useState<View>(() => {
    try {
      const saved = localStorage.getItem('activeView');
      if (saved && saved !== 'lobby') return saved as View;
    } catch (_) {}
    return 'lobby';
  });
  const [userRole, setUserRole] = useState<'admin' | 'operator' | 'driver' | 'client' | 'supervisor' | null>(() => {
    try {
      const backupStr = localStorage.getItem('quality_water_session_backup');
      if (backupStr) {
        const backup = JSON.parse(backupStr);
        if (backup?.userRole) return backup.userRole;
      }
    } catch (_) {}
    return null;
  });
  const [currentRoleView, setCurrentRoleView] = useState<'admin' | 'operator' | 'driver' | 'client' | 'supervisor' | null>(() => {
    try {
      const backupStr = localStorage.getItem('quality_water_session_backup');
      if (backupStr) {
        const backup = JSON.parse(backupStr);
        if (backup?.currentRoleView) return backup.currentRoleView;
      }
      const saved = localStorage.getItem('currentRoleView');
      if (saved) return saved as any;
    } catch (_) {}
    return null;
  });
  const [userName, setUserName] = useState<string | null>(() => {
    try {
      const backupStr = localStorage.getItem('quality_water_session_backup');
      if (backupStr) {
        const backup = JSON.parse(backupStr);
        if (backup?.userName) return normalizeEmployeeName(backup.userName);
      }
    } catch (_) {}
    return null;
  });
  const [session, setSession] = useState<any>(() => {
    try {
      const backupStr = localStorage.getItem('quality_water_session_backup');
      if (backupStr) {
        const backup = JSON.parse(backupStr);
        if (backup?.session) return backup.session;
      }
    } catch (_) {}
    return null;
  });
  const [loading, setLoading] = useState(true);
  const [darkMode, setDarkMode] = useState(false);
  const [employeeDBId, setEmployeeDBId] = useState<string | null>(() => {
    try {
      const backupStr = localStorage.getItem('quality_water_session_backup');
      if (backupStr) {
        const backup = JSON.parse(backupStr);
        if (backup?.employeeDBId) return backup.employeeDBId;
      }
    } catch (_) {}
    return null;
  });
  const employeeDBIdRef = useRef<string | null>(employeeDBId);
  useEffect(() => {
    employeeDBIdRef.current = employeeDBId;
  }, [employeeDBId]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  // Backup sync effect
  useEffect(() => {
    if (session) {
      try {
        localStorage.setItem('quality_water_session_backup', JSON.stringify({
          session,
          userRole,
          currentRoleView,
          userName,
          employeeDBId
        }));
      } catch (_) {}
    } else if (session === null) {
      try {
        localStorage.removeItem('quality_water_session_backup');
      } catch (_) {}
    }
  }, [session, userRole, currentRoleView, userName, employeeDBId]);

  useEffect(() => {
    try {
      if (userName || currentRoleView) {
        localStorage.setItem('qw_session', JSON.stringify({
          user_id: session?.user?.id || '00000000-0000-0000-0000-000000000000',
          employee_id: employeeDBId || undefined,
          user_name: userName || 'Empleado Demo',
          user_role: currentRoleView || userRole || 'repartidor'
        }));
      }
    } catch (_) {}
  }, [userName, currentRoleView, userRole, session, employeeDBId]);

  useEffect(() => {
    if (activeView && activeView !== 'lobby') {
      try {
        localStorage.setItem('activeView', activeView);
      } catch (_) {}
    }
  }, [activeView]);

  useEffect(() => {
    if (currentRoleView) {
      try {
        localStorage.setItem('currentRoleView', currentRoleView);
      } catch (_) {}
    }
  }, [currentRoleView]);

  // Listener para sincronización en tiempo real de permisos de módulos de repartidor (local + Supabase multidispositivo)
  useEffect(() => {
    const handlePermsChange = (e: any) => {
      if (e.detail && Array.isArray(e.detail) && e.detail.length > 0) {
        setDriverEnabledModules(e.detail);
      }
    };
    window.addEventListener('driver-permissions-changed', handlePermsChange);

    const fetchRemoteDriverPerms = async () => {
      try {
        const { data } = await supabase
          .from('notifications_log')
          .select('message')
          .eq('type', 'driver_permissions_config')
          .order('created_at', { ascending: false })
          .limit(1);

        if (data && data.length > 0 && data[0].message) {
          const parsed = JSON.parse(data[0].message);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setDriverEnabledModules(parsed);
            try {
              localStorage.setItem('qw_driver_enabled_modules', JSON.stringify(parsed));
            } catch (_) {}
          }
        }
      } catch (_) {}
    };

    fetchRemoteDriverPerms();

    const permsChannel = supabase
      .channel('driver_perms_sync_global')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications_log' }, (payload) => {
        const row = payload.new as any;
        if (row?.type === 'driver_permissions_config' && row?.message) {
          try {
            const parsed = JSON.parse(row.message);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setDriverEnabledModules(parsed);
              try {
                localStorage.setItem('qw_driver_enabled_modules', JSON.stringify(parsed));
              } catch (_) {}
            }
          } catch (_) {}
        }
      })
      .subscribe();

    return () => {
      window.removeEventListener('driver-permissions-changed', handlePermsChange);
      supabase.removeChannel(permsChannel);
    };
  }, []);

  // Event listener for cross-component navigation (e.g. from DeliveryRoute to cash_float)
  useEffect(() => {
    const handleNavEvent = (e: any) => {
      if (e.detail && typeof e.detail === 'string') {
        const targetView = e.detail as View;
        const allowedDriverViews = [...driverEnabledModules, 'profile'];
        if (currentRoleView === 'driver' && !allowedDriverViews.includes(targetView)) {
          const fallback = (driverEnabledModules[0] as View) || 'profile';
          setActiveView(fallback);
        } else {
          setActiveView(targetView);
        }
      }
    };
    window.addEventListener('navigate-view', handleNavEvent);
    return () => window.removeEventListener('navigate-view', handleNavEvent);
  }, [currentRoleView, driverEnabledModules]);

  // Security guard: If current role is driver and activeView is forbidden, instantly redirect to first allowed view
  useEffect(() => {
    if (currentRoleView === 'driver' && activeView !== 'lobby') {
      const allowedDriverViews = [...driverEnabledModules, 'profile'];
      if (!allowedDriverViews.includes(activeView)) {
        const fallback = (driverEnabledModules[0] as View) || 'profile';
        console.warn(`Redirigiendo chofer desde vista no autorizada (${activeView}) a '${fallback}'...`);
        setActiveView(fallback);
      }
    }
  }, [currentRoleView, activeView, driverEnabledModules]);

  useEffect(() => {
    let mounted = true;

    // Función auxiliar para auto-limpieza en caso de tokens corruptos
    const cleanCorruptTokens = () => {
      console.warn('Detectado token o sesión corrupta de Supabase. Limpiando almacenamiento local...');
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('sb-') || key.includes('supabase.auth.token'))) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach(k => {
          try {
            localStorage.removeItem(k);
          } catch (e) {}
        });
      } catch (e) {
        console.error('No se pudo limpiar localStorage:', e);
      }
    };

    // Control global de rechazos asíncronos para evitar alertas molestas y auto-recuperar la app
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (!mounted) return;
      const reason = event.reason;
      
      let message = '';
      try {
        message = reason?.message || reason?.error_description || String(reason || '');
        if (reason && typeof reason === 'object') {
          message += ' ' + JSON.stringify(reason);
        }
      } catch (_) {
        message = String(reason || '');
      }
      
      const lowerMsg = message.toLowerCase();
      if (
        lowerMsg.includes('failed to fetch') ||
        lowerMsg.includes('fetch') ||
        lowerMsg.includes('networkerror') ||
        lowerMsg.includes('network error') ||
        lowerMsg.includes('websocket')
      ) {
        try {
          event.preventDefault();
          event.stopImmediatePropagation?.();
          event.stopPropagation();
        } catch (_) {}
        return;
      }
      
      if (
        lowerMsg.includes('refresh token') || 
        lowerMsg.includes('refresh_token') || 
        lowerMsg.includes('invalid_grant') || 
        lowerMsg.includes('grant') || 
        lowerMsg.includes('authapierror') ||
        lowerMsg.includes('token not found')
      ) {
        console.warn('Capturado y mitigado error de Auth del servidor (unhandledrejection):', message);
        try {
          event.preventDefault();
          event.stopPropagation();
        } catch (_) {}

        cleanCorruptTokens();
        supabase.auth.signOut().catch(() => {});
        
        setSession(null);
        setUserRole(null);
        setCurrentRoleView(null);
        setUserName(null);
        setActiveView('lobby');
        setLoading(false);
      }
    };

    const handleGlobalError = (event: ErrorEvent) => {
      if (!mounted) return;
      const message = event.message || '';
      const errorObj = event.error;
      let fullMessage = message;
      try {
        if (errorObj) {
          fullMessage += ' ' + (errorObj.message || '') + ' ' + JSON.stringify(errorObj);
        }
      } catch (_) {}

      const lowerMsg = fullMessage.toLowerCase();
      if (
        lowerMsg.includes('refresh token') || 
        lowerMsg.includes('refresh_token') || 
        lowerMsg.includes('invalid_grant') ||
        lowerMsg.includes('grant') ||
        lowerMsg.includes('authapierror')
      ) {
        console.warn('Capturado y mitigado error de Auth en error global (onerror):', fullMessage);
        try {
          event.preventDefault();
          event.stopPropagation();
        } catch (_) {}

        cleanCorruptTokens();
        supabase.auth.signOut().catch(() => {});

        setSession(null);
        setUserRole(null);
        setCurrentRoleView(null);
        setUserName(null);
        setActiveView('lobby');
        setLoading(false);
      }
    };

    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    window.addEventListener('error', handleGlobalError);

    // Timeout de seguridad definitivo: si en 4 segundos la app sigue cargando por temas de red, forzamos el cierre de la pantalla de carga.
    // Esto asegura que la app siempre cargue el Lobby o la pantalla principal de forma inmediata.
    const safetyTimeoutId = setTimeout(() => {
      if (mounted) {
        console.warn('Freno de seguridad de carga activado (Timeout).');
        setLoading(false);
      }
    }, 4000);

    // 1. Escuchar cambios de autenticación
    console.log('Iniciando suscripción a cambios de Auth...');
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, currentSession) => {
      if (!mounted) return;
      console.log(`Evento de Auth detectado: ${event}`);
      
      if (currentSession) {
        setSession(currentSession);
        fetchUserRole(currentSession.user.id, currentSession.user.user_metadata?.full_name);
      } else if (event === 'SIGNED_OUT') {
        setSession(null);
        setUserRole(null);
        setCurrentRoleView(null);
        setActiveView('lobby');
        setLoading(false);
      }
    });

    // 1.5. Suscripción en tiempo real a la tabla de empleados
    console.log('Iniciando suscripción en tiempo real a cambios de empleados...');
    const employeesChannel = supabase
      .channel('employees-auth-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'employees' }, async (payload) => {
        const { data: { session: activeSession } } = await supabase.auth.getSession();
        if (!activeSession) return;
        
        const userId = activeSession.user.id;
        
        if (payload.eventType === 'DELETE') {
          // Si el registro eliminado coincide con nuestro auth_id o con nuestro id de DB
          if (payload.old && (payload.old.auth_id === userId || (employeeDBIdRef.current && payload.old.id === employeeDBIdRef.current))) {
            console.warn('Tu cuenta ha sido eliminada por el administrador. Cerrando sesión forzadamente...');
            handleLogout();
          }
        } else if (payload.eventType === 'UPDATE') {
          if (payload.new && payload.new.auth_id === userId) {
            if (payload.new.status === 'inactive') {
              console.warn('Tu cuenta ha sido desactivada. Cerrando sesión...');
              handleLogout();
            } else {
              fetchUserRole(userId);
            }
          }
        }
      })
      .subscribe();

    // 2. Intento de carga inicial de sesión
    const init = async () => {
      console.log('Iniciando carga inicial de sesión...');
      try {
        const { data: { session: initialSession }, error } = await supabase.auth.getSession();
        
        if (!mounted) return;

        if (error) {
          console.error('Error al recuperar sesión inicial:', error);
          if (
            error.message?.includes('Refresh Token') || 
            error.message?.includes('refresh_token') || 
            error.message?.includes('grant')
          ) {
            cleanCorruptTokens();
            await supabase.auth.signOut().catch(() => {});
            setSession(null);
            setUserRole(null);
            setCurrentRoleView(null);
            setActiveView('lobby');
          }
        } else if (initialSession) {
          console.log('Sesión inicial recuperada con éxito');
          setSession(initialSession);
          await fetchUserRole(initialSession.user.id, initialSession.user.user_metadata?.full_name);
        } else {
          console.log('No inicial de Supabase. Comprobando backup...');
          // Si no hay sesión devuelta por Supabase pero tenemos backup, ¡lo conservamos!
          const backupStr = localStorage.getItem('quality_water_session_backup');
          let hasBackup = false;
          if (backupStr) {
            try {
              const backup = JSON.parse(backupStr);
              if (backup && backup.session) {
                console.log('Sesión recuperada desde el backup de localStorage en refresh');
                setSession(backup.session);
                setUserRole(backup.userRole);
                setCurrentRoleView(backup.currentRoleView);
                setUserName(backup.userName);
                if (backup.employeeDBId) {
                  setEmployeeDBId(backup.employeeDBId);
                } else if (backup.session?.user?.id) {
                  fetchUserRole(backup.session.user.id, backup.userName);
                }
                hasBackup = true;
              }
            } catch (_) {}
          }
          
          if (!hasBackup) {
            setUserRole(null);
            setCurrentRoleView(null);
            setActiveView('lobby');
          }
        }
      } catch (err: any) {
        console.error('Fallo de inicialización crítica en init:', err);
        const errMsg = err?.message || String(err || '');
        if (
          errMsg.includes('Refresh Token') || 
          errMsg.includes('refresh_token') || 
          errMsg.includes('grant')
        ) {
          cleanCorruptTokens();
          await supabase.auth.signOut().catch(() => {});
          setSession(null);
          setUserRole(null);
          setCurrentRoleView(null);
          setActiveView('lobby');
        }
      } finally {
        if (mounted) {
          clearTimeout(safetyTimeoutId);
          setLoading(false);
        }
      }
    };

    init();

    return () => {
      mounted = false;
      clearTimeout(safetyTimeoutId);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
      window.removeEventListener('error', handleGlobalError);
      subscription.unsubscribe();
      employeesChannel.unsubscribe();
    };
  }, []);

  useEffect(() => {
    // Si la pantalla es móvil, cerrar el sidebar por defecto para que no obstaculice
    if (window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  }, []);

  const fetchUserRole = async (userId: string, defaultName?: string) => {
    try {
      console.log('Cargando rol para:', userId);
      // Timeout para la consulta a la base de datos (12 segundos máximo para cold-starts de Supabase)
      const rolePromise = supabase
        .from('employees')
        .select('id, role, name, status')
        .eq('auth_id', userId)
        .maybeSingle();

      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Timeout en DB')), 12000)
      );

      const { data, error }: any = await Promise.race([rolePromise, timeoutPromise]);
      
      if (error) throw error;

      if (data) {
        // Guardamos el id local de la base de datos para la sincronización RLS/Delete
        setEmployeeDBId(data.id);

        // Check if user is inactive
        if (data.status === 'inactive') {
          console.warn('Usuario inactivo detectado. Cerrando sesión...');
          handleLogout();
          return;
        }

        let role = String(data.role || 'driver').toLowerCase();
        
        // Normalización de roles (Español -> English Interno)
        if (role === 'planta' || role === 'operador') role = 'operator';
        if (role === 'repartidor' || role === 'chofer') role = 'driver';
        if (role === 'cliente') role = 'client';
        if (role === 'administrador') role = 'admin';
        if (role === 'supervisor' || role === 'super') role = 'supervisor';
        
        setUserRole(role as any);
        
        // Mantener la vista de rol seleccionada previamente EXCLUSIVAMENTE para administradores reales
        const savedRoleView = localStorage.getItem('currentRoleView');
        const finalRoleView = (role === 'admin' && savedRoleView && ['admin', 'operator', 'driver', 'client', 'supervisor'].includes(savedRoleView))
          ? (savedRoleView as any)
          : (role as any);
          
        setCurrentRoleView(finalRoleView);
        setUserName(normalizeEmployeeName(data.name));
        
        // Cambio de vista inmediato respetando la selección previa de localStorage y permisos del rol
        const savedActiveView = localStorage.getItem('activeView');
        const allowedDriverViews = [...driverEnabledModules, 'profile'];
        const defaultDriverView = (driverEnabledModules[0] as View) || 'profile';
        
        if (finalRoleView === 'driver') {
          if (savedActiveView && allowedDriverViews.includes(savedActiveView)) {
            setActiveView(savedActiveView as View);
          } else {
            setActiveView(defaultDriverView);
          }
        } else if (finalRoleView === 'client') {
          setActiveView(savedActiveView === 'profile' ? 'profile' : 'client_status');
        } else if (savedActiveView && savedActiveView !== 'lobby') {
          setActiveView(savedActiveView as View);
        } else if (activeView === 'lobby') {
          switch(finalRoleView) {
            case 'admin': setActiveView('metrics'); break;
            case 'operator': setActiveView('pos'); break;
            case 'driver': setActiveView(defaultDriverView); break;
            case 'supervisor': setActiveView('supervisor_attendance'); break;
            case 'client': setActiveView('client_status'); break;
            default: setActiveView(defaultDriverView);
          }
        }
      } else {
        // If data is null, they have an auth session but no entry in 'employees'
        // Let's check how old their auth account is.
        // If it was created more than 90 seconds ago, they were definitely deleted by the admin!
        const userCreatedAt = session?.user?.created_at ? new Date(session.user.created_at).getTime() : 0;
        const now = Date.now();
        if (userCreatedAt > 0 && (now - userCreatedAt > 90 * 1000)) {
          console.warn('Usuario eliminado detectado en base de datos. Cerrando sesión forzadamente...');
          handleLogout();
          return;
        }

        // If newly created, let's auto-create the employees row so they persist properly
        console.log('Autocreando registro de empleado para nueva cuenta de auth...');
        const newRecord: Record<string, any> = {
          auth_id: userId,
          name: normalizeEmployeeName(session?.user?.user_metadata?.full_name || defaultName || 'Nuevo Registro'),
          email: session?.user?.email,
          phone: session?.user?.user_metadata?.phone || '',
          role: session?.user?.user_metadata?.role || 'driver',
          status: 'active'
        };

        let { error: insError } = await supabase.from('employees').insert([newRecord]);
        if (insError && (insError.code === '42703' || insError.code === 'PGRST204' || insError.message?.toLowerCase().includes('column'))) {
          const { phone: _omitPhone, ...minimalRecord } = newRecord;
          const retryRes = await supabase.from('employees').insert([minimalRecord]);
          insError = retryRes.error;
        }
        if (!insError) {
          // Retry fetching
          setTimeout(() => fetchUserRole(userId, defaultName), 1000);
        } else {
          setUserRole('driver');
          setCurrentRoleView('driver');
          setUserName(normalizeEmployeeName(defaultName || 'Repartidor'));
          
          const savedActiveView = localStorage.getItem('activeView');
          const allowedDriverViews = [...driverEnabledModules, 'profile'];
          const defaultDriverView = (driverEnabledModules[0] as View) || 'profile';
          if (savedActiveView && allowedDriverViews.includes(savedActiveView)) {
            setActiveView(savedActiveView as View);
          } else {
            setActiveView(defaultDriverView);
          }
        }
      }
    } catch (err) {
      console.error('Error obteniendo rol:', err);
      setUserRole('driver');
      setCurrentRoleView('driver');
      setUserName(normalizeEmployeeName(defaultName || 'Usuario'));
      
      const savedActiveView = localStorage.getItem('activeView');
      const allowedDriverViews = [...driverEnabledModules, 'profile'];
      const defaultDriverView = (driverEnabledModules[0] as View) || 'profile';
      if (savedActiveView && allowedDriverViews.includes(savedActiveView)) {
        setActiveView(savedActiveView as View);
      } else {
        setActiveView(defaultDriverView);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRoleSelection = (role: 'admin' | 'operator' | 'driver' | 'client' | 'supervisor') => {
    // This is now purely for visual priority if needed, but real role comes from DB
    requestPermissions();
  };

  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    
    console.log('Cierre de sesión iniciado...');
    
    try {
      // Intentamos cerrar sesión en segundo plano, no bloqueamos la UI
      supabase.auth.signOut().catch(err => console.warn('Supabase signOut error (ignorable):', err));
    } catch (e) {
      console.error('Excepción en logout:', e);
    } finally {
      // Limpieza inmediata y forzada
      try {
        localStorage.removeItem('activeView');
        localStorage.removeItem('currentRoleView');
        localStorage.removeItem('quality_water_session_backup');
        localStorage.removeItem('qw_session');
      } catch (_) {}
      setSession(null);
      setUserRole(null);
      setCurrentRoleView(null);
      setUserName(null);
      setEmployeeDBId(null);
      setActiveView('lobby');
      setLoggingOut(false);
      console.log('Sesión cerrada exitosamente en local');
    }
  };

  const getNavItems = () => {
    let items: any[] = [];
    
    if (currentRoleView === 'admin') {
      items = [
        { id: 'dashboard', label: 'Pedidos', icon: LayoutDashboard },
        { id: 'pos', label: 'Venta POS', icon: CreditCard },
        { id: 'sales_history_customers', label: 'Historial por Clientes', icon: Users },
        { id: 'sales_history_employees', label: 'Historial por Empleados', icon: Truck },
        { id: 'transfer_sales', label: 'Ventas Transferencia', icon: CreditCard },
        { id: 'borrowed_jugs', label: 'Garrafones Fiados', icon: PackageCheck },
        { id: 'manual', label: 'Manual Usuario', icon: BookOpen },
        { id: 'inventory', label: 'Gestión de Productos', icon: Package },
        { id: 'metrics', label: 'Métricas', icon: TrendingUp },
        { id: 'attendance', label: 'Asistencia', icon: Clock },
        { id: 'cash_float', label: 'Cierre de Caja', icon: DollarSign },
        { id: 'sales', label: 'Historial de Ventas', icon: History },
        { id: 'customers', label: 'Clientes', icon: Users },
        { id: 'driver_sales', label: 'Empleados', icon: Truck },
        { id: 'employee_sales', label: 'Ventas por Empleado', icon: Award },
        { id: 'plant_cut', label: 'Caja Planta', icon: Store },
        { id: 'quality', label: 'Calidad', icon: ShieldCheck },
        { id: 'notifications', label: 'Notificaciones', icon: Bell },
        { id: 'driver_permissions', label: 'Permisos Repartidor', icon: Settings },
        { id: 'backup', label: 'Respaldo y Seguridad', icon: Database },
        { id: 'profile', label: 'Perfil', icon: User },
      ];
    } else if (currentRoleView === 'driver') {
      const allDriverItems = [
        { id: 'attendance', label: 'Asistencia GPS', icon: Clock },
        { id: 'route', label: 'Mi Ruta', icon: Truck },
        { id: 'borrowed_jugs', label: 'Garrafones Fiados', icon: PackageCheck },
        { id: 'transfer_sales', label: 'Mis Transferencias', icon: CreditCard },
        { id: 'cash_float', label: 'Cierre de Caja', icon: DollarSign },
        { id: 'manual', label: 'Manual Usuario', icon: BookOpen },
        { id: 'notifications', label: 'Notificaciones', icon: Bell },
        { id: 'profile', label: 'Perfil', icon: User },
      ];
      items = allDriverItems.filter(item => item.id === 'profile' || driverEnabledModules.includes(item.id));
    } else if (currentRoleView === 'operator') {
      items = [
        { id: 'pos', label: 'Rol Ventas (POS)', icon: CreditCard },
        { id: 'dashboard', label: 'Gestión de Pedidos', icon: LayoutDashboard },
        { id: 'sales', label: 'Historial Ventas', icon: History },
        { id: 'customers', label: 'Clientes', icon: Users },
        { id: 'attendance', label: 'Registrar Asistencia', icon: Clock },
        { id: 'cash_float', label: 'Fondo de Caja', icon: DollarSign },
        { id: 'manual', label: 'Manual Usuario', icon: BookOpen },
        { id: 'notifications', label: 'Notificaciones', icon: Bell },
        { id: 'profile', label: 'Perfil', icon: User },
      ];
    } else if (currentRoleView === 'client') {
      items = [
        { id: 'client_status', label: 'Mi Pedido', icon: MessageSquare },
        { id: 'profile', label: 'Perfil', icon: User },
      ];
    } else if (currentRoleView === 'supervisor') {
      items = [
        { id: 'dashboard', label: 'Gestión de Pedidos', icon: LayoutDashboard },
        { id: 'sales_history_customers', label: 'Historial por Clientes', icon: Users },
        { id: 'sales_history_employees', label: 'Historial por Empleados', icon: Truck },
        { id: 'transfer_sales', label: 'Ventas Transferencia', icon: CreditCard },
        { id: 'attendance', label: 'Registrar Mi Asistencia', icon: Clock },
        { id: 'supervisor_attendance', label: 'Supervisar Asistencias', icon: Users },
        { id: 'driver_sales', label: 'Empleados', icon: Truck },
        { id: 'employee_sales', label: 'Ventas por Empleado', icon: Award },
        { id: 'cash_float', label: 'Cierre de Caja', icon: DollarSign },
        { id: 'supervisor_cash_closure', label: 'Supervisar Cortes', icon: ShieldCheck },
        { id: 'profile', label: 'Perfil', icon: User },
      ];
    }

    // Agregar accesos directos de cambio de rol EXCLUSIVAMENTE para el administrador real
    if (userRole === 'admin') {
      if (currentRoleView === 'admin') {
        items.push(
          { id: 'switch_to_operator', label: 'Vista Planta', icon: Store, isShortcut: true },
          { id: 'switch_to_driver', label: 'Vista Repartidor', icon: Truck, isShortcut: true },
          { id: 'switch_to_supervisor', label: 'Vista Supervisor', icon: ShieldCheck, isShortcut: true }
        );
      } else {
        items.push(
          { id: 'switch_to_admin', label: 'Ver Admin', icon: ShieldCheck, isShortcut: true }
        );
      }
    }

    return items;
  };

  const handleNavClick = (itemId: string) => {
    if (itemId === 'switch_to_operator') {
      setCurrentRoleView('operator');
      setActiveView('pos');
    } else if (itemId === 'switch_to_driver') {
      setCurrentRoleView('driver');
      const driverStartView = driverEnabledModules.includes('route')
        ? 'route'
        : ((driverEnabledModules[0] as View) || 'profile');
      setActiveView(driverStartView);
    } else if (itemId === 'switch_to_supervisor') {
      setCurrentRoleView('supervisor');
      setActiveView('supervisor_attendance');
    } else if (itemId === 'switch_to_admin') {
      setCurrentRoleView('admin');
      setActiveView('metrics');
    } else {
      setActiveView(itemId as View);
    }

    // Auto-close sidebar on mobile after clicking a navigation item
    if (window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-6 text-center">
        <div className="relative mb-8">
          <div className="w-20 h-20 border-4 border-sky-500/10 border-t-sky-500 rounded-full animate-spin" />
          <div className="absolute inset-0 flex items-center justify-center">
            <Droplets size={32} className="text-sky-500 animate-bounce" />
          </div>
        </div>
        <div className="space-y-4">
          <div className="space-y-2">
            <h1 className="text-2xl font-black text-white uppercase tracking-tight italic">Quality<span className="text-sky-500">Water</span></h1>
            <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.4em] animate-pulse">Iniciando Centro de Control...</p>
          </div>
          <button 
            onClick={() => setLoading(false)}
            className="text-[10px] font-black text-slate-600 uppercase tracking-widest hover:text-sky-500 transition-colors border border-slate-800 px-4 py-2 rounded-full"
          >
            ¿Tarda mucho? Cargar Manualmente
          </button>
        </div>
      </div>
    );
  }

  const navItems = getNavItems();

  if (!session) {
    return (
      <>
        <AppDialogHost />
        <Lobby onSelectRole={handleRoleSelection} />
      </>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col transition-colors duration-300 ${darkMode ? 'dark bg-slate-950 text-slate-100' : 'text-slate-800 bg-[#f1f5f9]'}`}>
      <AppDialogHost />
      
      {/* Background overlay for mobile when sidebar is open */}
      {isSidebarOpen && (
        <div 
          onClick={() => setIsSidebarOpen(false)}
          className="md:hidden fixed inset-0 bg-black/60 z-[45] backdrop-blur-xs transition-opacity duration-300 animate-fade-in"
        />
      )}

      {/* Header - Mobile Only */}
      <header className={`md:hidden shrink-0 sticky top-0 z-[50] border-b transition-colors duration-300 ${darkMode ? 'bg-slate-900/95 backdrop-blur-md border-slate-800' : 'bg-white/95 backdrop-blur-md border-slate-250'}`}>
        <div className="flex items-center justify-between p-3.5">
          <div className="flex items-center gap-3">
            {/* Hamburger / Close Toggle Button */}
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className={`p-2.5 rounded-xl transition-all ${
                darkMode 
                  ? 'bg-slate-800 text-white hover:bg-slate-700 active:scale-95' 
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 active:scale-95'
              }`}
              title={isSidebarOpen ? "Cerrar menú" : "Abrir menú"}
              aria-label="Toggle menú"
            >
              {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </button>

            <div className="flex items-center gap-2">
              <img 
                src="https://cossma.com.mx/purificadora.jpg" 
                alt="Logo" 
                className="w-8 h-8 object-contain rounded"
              />
              <div className="flex flex-col">
                <span className="font-display font-black text-sm tracking-tight leading-none text-slate-800 dark:text-white">
                  Quality<span className="text-sky-500">Water</span>
                </span>
                <span className="text-[8px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 mt-1">{userName || 'Usuario'}</span>
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            {isInstallable && (
              <button
                onClick={installApp}
                title="Instalar App"
                className="p-2 rounded-xl bg-sky-500/10 text-sky-500 hover:bg-sky-500 hover:text-white transition-all flex items-center gap-1"
              >
                <Download size={14} />
                <span className="text-[8px] font-black uppercase tracking-tight">Instalar</span>
              </button>
            )}
            <SmartSupabaseButton />
            <NotificationHub userRole={currentRoleView} onViewAll={() => setActiveView('notifications')} />
            <button 
              onClick={() => setDarkMode(!darkMode)}
              className={`p-2 rounded-xl transition-colors ${darkMode ? 'bg-slate-800 text-amber-400' : 'bg-slate-100 text-slate-500'}`}
            >
              {darkMode ? <Sun size={15} /> : <Moon size={15} />}
            </button>
          </div>
        </div>


      </header>

      {/* Toast Notification Container Removed */}

      {/* Sidebar - Desktop and Mobile responsive navigation */}
      <motion.aside
        initial={false}
        animate={{ width: isSidebarOpen ? 280 : (typeof window !== 'undefined' && window.innerWidth < 768 ? 280 : 80) }}
        className={`flex flex-col fixed inset-y-0 left-0 z-50 border-r transition-transform duration-300 ease-in-out ${
          isSidebarOpen 
            ? 'translate-x-0' 
            : '-translate-x-full md:translate-x-0'
        } ${darkMode ? 'bg-slate-900 border-slate-800 text-white' : 'bg-slate-900 text-white border-slate-800'}`}
      >
        <div 
          className="p-6 flex items-center gap-3 group border-b border-slate-800/50"
        >
          <img 
            src="https://cossma.com.mx/purificadora.jpg" 
            alt="Logo" 
            className="w-10 h-10 object-contain rounded-lg group-hover:scale-110 transition-transform"
          />
          {isSidebarOpen && (
            <div className="flex flex-col">
              <span className="font-display font-bold text-lg tracking-tight whitespace-nowrap leading-none">Quality<span className="text-sky-400">Water</span></span>
              <span className="text-[8px] font-black uppercase tracking-widest text-slate-500 mt-1">{userName || 'Usuario'}</span>
            </div>
          )}
        </div>

          <nav className="flex-1 px-4 mt-4 space-y-2 overflow-y-auto custom-scrollbar-sidebar">
            {isInstallable && (
              <button
                onClick={installApp}
                className="w-full flex items-center justify-start text-left gap-4 px-4 py-3 rounded-xl transition-all bg-sky-500/10 text-sky-400 hover:bg-sky-500 hover:text-white mb-4 border border-sky-500/20"
              >
                <Download size={22} className="shrink-0" />
                {isSidebarOpen && <span className="text-[10px] font-black uppercase tracking-widest text-left">Instalar Aplicación</span>}
              </button>
            )}

            {navItems.map((item: any) => (
            <button
              key={item.id}
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center justify-start text-left gap-4 px-4 py-3 rounded-xl transition-all ${
                item.isShortcut 
                  ? 'border border-dashed border-amber-500/30 text-amber-400 hover:bg-amber-500/10 hover:text-amber-300'
                  : activeView === item.id 
                    ? 'bg-sky-500 text-white shadow-lg shadow-sky-500/20 font-bold' 
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <item.icon size={22} className={item.isShortcut ? 'text-amber-400 animate-pulse shrink-0' : 'shrink-0'} />
              {isSidebarOpen && <span className="text-sm font-bold uppercase tracking-wider text-left">{item.label}</span>}
            </button>
          ))}
          
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-start text-left gap-4 px-4 py-3 rounded-xl transition-all text-slate-400 hover:bg-rose-500/10 hover:text-rose-400 mt-8"
          >
            <LogOut size={22} className="shrink-0" />
            {isSidebarOpen && <span className="text-sm font-bold uppercase tracking-wider text-slate-400 text-left">Cerrar Sesión</span>}
          </button>
        </nav>

        <div className="p-6">
          <button 
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="w-full flex items-center justify-center p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-white transition-colors"
          >
            {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </motion.aside>

      <main className={`flex-1 flex flex-col transition-all duration-300 ${isSidebarOpen ? 'md:ml-[280px]' : 'md:ml-[80px]'}`}>
        {/* Header - Desktop */}
        <header className={`h-16 hidden md:flex border-b items-center justify-between px-6 shrink-0 sticky top-0 z-50 transition-colors ${darkMode ? 'bg-slate-900/80 backdrop-blur-md border-slate-800' : 'bg-white/80 backdrop-blur-md border-slate-200'}`}>
          <div className="flex items-center gap-4">
            <h2 className="text-sm font-black uppercase tracking-widest text-slate-400">
              {navItems.find((i: any) => i.id === activeView)?.label || 'Panel'}
            </h2>
          </div>
          
          <div className="flex items-center gap-6">
            <SmartSupabaseButton />
            <NotificationHub userRole={currentRoleView} onViewAll={() => setActiveView('notifications')} />
            {isInstallable && (
              <button
                onClick={installApp}
                title="Instalar App"
                className="p-2 rounded-lg bg-sky-500/10 text-sky-500 hover:bg-sky-500 hover:text-white transition-all flex items-center gap-2"
              >
                <Download size={18} />
                <span className="text-[9px] font-black uppercase tracking-tight">Instalar</span>
              </button>
            )}
            <button 
              onClick={() => setDarkMode(!darkMode)}
              className={`p-2 rounded-lg transition-colors ${darkMode ? 'bg-slate-800 text-amber-400' : 'bg-slate-100 text-slate-500'}`}
            >
              {darkMode ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <div className="flex items-center gap-4">
              <div className="text-right hidden sm:block">
                <p className="text-[10px] font-black text-sky-500 uppercase tracking-widest leading-none mb-1">
                  {currentRoleView === 'admin' ? 'Administrador' : 
                   currentRoleView === 'operator' ? 'Planta' : 
                   currentRoleView === 'driver' ? 'Repartidor' : 
                   currentRoleView === 'supervisor' ? 'Supervisor' : 'Cliente'}
                  {currentRoleView !== userRole && (
                    <span className="text-amber-500 ml-1 text-[8px] tracking-normal lowercase italic">(vista)</span>
                  )}
                </p>
                <p className="text-xs font-bold text-slate-700 uppercase italic">{userName || 'Usuario'}</p>
              </div>
              <div className="bg-emerald-500 w-2 h-2 rounded-full animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.5)]" title="Sistema Online" />
            </div>
          </div>
        </header>

        {/* Content Area */}
        <div className="flex-1 p-4 md:p-8 flex flex-col lg:flex-row gap-6 overflow-hidden min-w-0 md:h-[calc(100vh-64px)]">
          <div className="flex-1 flex flex-col min-w-0 overflow-y-auto custom-scrollbar md:pr-2">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeView}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="flex-1"
              >
                <ErrorBoundary fallbackTitle={`Error en la vista: ${activeView}`}>
                {activeView === 'supervisor_attendance' ? (
                  <SupervisorDashboard initialTab="attendance" userName={userName} userRole={currentRoleView || 'supervisor'} />
                ) : activeView === 'supervisor_cash_closure' ? (
                  <SupervisorDashboard initialTab="cash_closure" userName={userName} userRole={currentRoleView || 'supervisor'} />
                ) : activeView === 'borrowed_jugs' ? <BorrowedJugs userRole={currentRoleView || 'admin'} userName={userName} /> : activeView === 'dashboard' ? <Dashboard userRole={currentRoleView} /> : 
                 activeView === 'inventory' ? <Inventory userRole={currentRoleView} /> :
                 activeView === 'pos' ? <POS userRole={currentRoleView} userName={userName} /> :
                 activeView === 'finances' ? <Finances userRole={currentRoleView} userName={userName} /> :
                 activeView === 'metrics' ? <Finances initialTab="metrics" userRole={currentRoleView} userName={userName} /> :
                 activeView === 'sales' ? <Finances initialTab="sales" userRole={currentRoleView} userName={userName} /> :
                 activeView === 'customers' ? <Finances initialTab="customers" userRole={currentRoleView} userName={userName} /> :
                 activeView === 'driver_sales' ? <Finances initialTab="driver_sales" userRole={currentRoleView} userName={userName} /> :
                 activeView === 'employee_sales' ? <Finances initialTab="employee_sales" userRole={currentRoleView} userName={userName} /> :
                 activeView === 'plant_cut' ? <Finances initialTab="plant_cut" userRole={currentRoleView} userName={userName} /> :
                 activeView === 'attendance' ? <Attendance userRole={currentRoleView} userName={userName} /> :
                 activeView === 'cash_float' ? <CashFloat userRole={currentRoleView} userName={userName} /> :
                 activeView === 'quality' ? <QualityLog userRole={currentRoleView} userName={userName} /> :
                 activeView === 'route' ? <DeliveryRoute userRole={currentRoleView} userName={userName} /> :
                 activeView === 'client_status' ? <ClientStatus userRole={currentRoleView} userName={userName} /> :
                 activeView === 'notifications' ? <Notifications userRole={currentRoleView} /> :
                 activeView === 'manual' ? <Manual role={currentRoleView} /> :
                 activeView === 'sales_history' ? <SalesHistory userRole={currentRoleView} /> :
                 activeView === 'sales_history_customers' ? <SalesHistoryCustomers userRole={currentRoleView || 'admin'} /> :
                 activeView === 'sales_history_employees' ? <SalesHistoryEmployees userRole={currentRoleView || 'admin'} /> :
                 activeView === 'transfer_sales' ? <TransferSales userRole={currentRoleView || 'admin'} userName={userName} /> :
                 activeView === 'driver_permissions' ? <DriverPermissions /> :
                 activeView === 'backup' ? <BackupManager /> :
                 <Profile onNameUpdated={(newName) => setUserName(normalizeEmployeeName(newName))} />}
                </ErrorBoundary>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </main>
    </div>
  );
}

