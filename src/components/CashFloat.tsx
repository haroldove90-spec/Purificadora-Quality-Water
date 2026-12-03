import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  DollarSign, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  ArrowRight, 
  Lock, 
  Unlock, 
  FileText, 
  TrendingUp, 
  User, 
  Plus, 
  RefreshCw, 
  Download, 
  UserPlus, 
  Trash2,
  ChevronRight,
  ClipboardList,
  Check,
  Building,
  Printer,
  Loader2,
  X
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { exportToPDF } from '../utils/pdfExport';
import { namesMatch, normalizeEmployeeName, getLocalDateString } from '../utils/nameHelper';
import { appConfirm } from '../utils/appDialogs';

interface CashFloatProps {
  userRole?: 'admin' | 'operator' | 'driver' | 'client' | 'supervisor' | string | null;
  userName?: string | null;
}

interface Employee {
  id: string;
  user_id?: string;
  name: string;
  role: string;
  phone?: string;
  status?: string;
}

interface AttendanceRecord {
  id: string;
  user_name: string;
  user_role?: string;
  work_date: string;
  check_in?: string;
  check_out?: string;
  last_location?: any; // JSONB storage
}

interface OrderItemSummary {
  driverName: string;
  salesTotal: number;
  ordersCount: number;
  transferTotal: number;
  transferOrdersCount: number;
  loansTotal: number;
  loansCount: number;
  recoveredLoansTotal: number;
  recoveredLoansCount: number;
}

export default function CashFloat({ userRole, userName }: CashFloatProps) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendances, setAttendances] = useState<AttendanceRecord[]>([]);
  const [todaySales, setTodaySales] = useState<Record<string, OrderItemSummary>>({});
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [rawActiveDriverSession, setRawActiveDriverSession] = useState<any>(null);
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([]);

  // Helper to safely parse JSON field to object
  const parseJsonFields = (val: any): any => {
    if (!val) return {};
    if (typeof val === 'object') return val;
    try {
      return JSON.parse(val);
    } catch (_) {
      return {};
    }
  };

  const getBaseRole = () => {
    try {
      const backupStr = localStorage.getItem('quality_water_session_backup');
      if (backupStr) {
        const backup = JSON.parse(backupStr);
        if (backup?.userRole) return backup.userRole;
      }
    } catch (_) {}
    return currentUser?.role || 'driver';
  };

  const getSyncedTrips = (loc: any): any[] => {
    const rootTrips = Array.isArray(loc?.trips) ? loc.trips : [];
    const sessionTrips = Array.isArray(loc?.driver_session?.trips) ? loc.driver_session.trips : [];
    if (rootTrips.length === 0) return sessionTrips;
    if (sessionTrips.length === 0) return rootTrips;
    const mergedMap = new Map<string, any>();
    sessionTrips.forEach((t: any) => {
      if (t?.id) mergedMap.set(t.id, t);
    });
    rootTrips.forEach((t: any) => {
      if (t?.id) {
        const prev = mergedMap.get(t.id);
        if (!prev) {
          mergedMap.set(t.id, t);
        } else {
          // Prefer closed status or higher activity count when reconciling
          const prevScore = (prev.status === 'closed' ? 1000 : 0) + (Number(prev.sold_qty) || 0) + (Number(prev.borrowed_qty) || 0);
          const rootScore = (t.status === 'closed' ? 1000 : 0) + (Number(t.sold_qty) || 0) + (Number(t.borrowed_qty) || 0);
          mergedMap.set(t.id, rootScore >= prevScore ? t : prev);
        }
      }
    });
    return Array.from(mergedMap.values());
  };

  const getResolvedDriverSession = (rawSession: any) => {
    if (!rawSession) return null;
    const loc = parseJsonFields(rawSession.last_location);
    const baseRole = getBaseRole();
    const activeRole = userRole || currentUser?.role || 'driver'; // active role view

    if (baseRole === 'driver' && activeRole === 'operator') {
      if (loc.operator_session) {
        return {
          ...rawSession,
          last_location: loc.operator_session
        };
      }
      return {
        ...rawSession,
        last_location: {
          cash_float: undefined,
          cash_closed: false,
          trips: []
        }
      };
    } else {
      const syncedTrips = getSyncedTrips(loc);
      if (loc.driver_session) {
        return {
          ...rawSession,
          last_location: {
            ...loc.driver_session,
            trips: syncedTrips
          }
        };
      }
      return {
        ...rawSession,
        last_location: {
          ...loc,
          trips: syncedTrips
        }
      };
    }
  };

  const activeDriverSession = getResolvedDriverSession(rawActiveDriverSession);
  const setActiveDriverSession = setRawActiveDriverSession;

  const getDriverSalesObj = (driverName: string): OrderItemSummary => {
    const defaultObj: OrderItemSummary = {
      driverName: driverName,
      salesTotal: 0,
      ordersCount: 0,
      transferTotal: 0,
      transferOrdersCount: 0,
      loansTotal: 0,
      loansCount: 0,
      recoveredLoansTotal: 0,
      recoveredLoansCount: 0
    };

    const emp = employees.find(e => namesMatch(e.name, driverName));
    const isOperator = emp
      ? emp.role === 'operator'
      : (namesMatch(driverName, currentUser.name) && currentUser.role === 'operator');

    if (isOperator) {
      const ownKey = Object.keys(todaySales).find(k => namesMatch(k, driverName));
      const mostradorKey = Object.keys(todaySales).find(k => namesMatch(k, 'Mostrador'));
      
      const ownSales = ownKey ? todaySales[ownKey] : defaultObj;
      const mostradorSales = mostradorKey ? todaySales[mostradorKey] : defaultObj;
      
      return {
        driverName: driverName,
        salesTotal: (ownSales.salesTotal || 0) + (mostradorSales.salesTotal || 0),
        ordersCount: (ownSales.ordersCount || 0) + (mostradorSales.ordersCount || 0),
        transferTotal: (ownSales.transferTotal || 0) + (mostradorSales.transferTotal || 0),
        transferOrdersCount: (ownSales.transferOrdersCount || 0) + (mostradorSales.transferOrdersCount || 0),
        loansTotal: (ownSales.loansTotal || 0) + (mostradorSales.loansTotal || 0),
        loansCount: (ownSales.loansCount || 0) + (mostradorSales.loansCount || 0),
        recoveredLoansTotal: (ownSales.recoveredLoansTotal || 0) + (mostradorSales.recoveredLoansTotal || 0),
        recoveredLoansCount: (ownSales.recoveredLoansCount || 0) + (mostradorSales.recoveredLoansCount || 0)
      };
    }

    const foundKey = Object.keys(todaySales).find(k => namesMatch(k, driverName));
    return foundKey ? todaySales[foundKey] : defaultObj;
  };
  
  // Toggle for admins and operators to view either the master list or personal drawer
  const [viewMode, setViewMode] = useState<'admin' | 'personal'>('personal');

  // States for Route Trips and loads
  const [activeTabTruck, setActiveTabTruck] = useState<'trips' | 'info'>('trips');
  const [tripLoadedQty, setTripLoadedQty] = useState<number>(20);
  const [tripUnsoldQty, setTripUnsoldQty] = useState<number>(0);
  const [tripEmptyQty, setTripEmptyQty] = useState<number>(20);
  const [dispatchDriverName, setDispatchDriverName] = useState<string>('');
  const [dispatchLoadedQty, setDispatchLoadedQty] = useState<number>(20);

  // New assignment form state
  const [formEmployeeName, setFormEmployeeName] = useState('');
  const [formFloatAmount, setFormFloatAmount] = useState('600');
  const [formDate, setFormDate] = useState('');
  const [formTime, setFormTime] = useState('');

  // Tick local date and time in real-time
  useEffect(() => {
    const updateDateTime = () => {
      const now = new Date();
      
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      setFormDate(`${yyyy}-${mm}-${dd}`);

      const hh = String(now.getHours()).padStart(2, '0');
      const mins = String(now.getMinutes()).padStart(2, '0');
      const secs = String(now.getSeconds()).padStart(2, '0');
      setFormTime(`${hh}:${mins}:${secs}`);
    };
    updateDateTime();
    const interval = setInterval(updateDateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleFormAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formEmployeeName) {
      alert('Por favor selecciona un empleado del menú desplegable.');
      return;
    }
    const val = Number(formFloatAmount);
    if (isNaN(val) || val <= 0) {
      alert('Por favor ingresa una cantidad en pesos válida mayor a cero.');
      return;
    }
    await handleAssignFloat(formEmployeeName, val);
    setFormEmployeeName(''); // Reset selection upon successful assignment
  };

  // Modals and inputs
  const [selectedDriverForFloat, setSelectedDriverForFloat] = useState<Employee | null>(null);
  const [assignedSuccessModal, setAssignedSuccessModal] = useState<{ employeeName: string; amount: number } | null>(null);
  const [customFloatAmount, setCustomFloatAmount] = useState('600');
  const [selectedDriverForClose, setSelectedDriverForClose] = useState<any | null>(null);
  const [routeExpenses, setRouteExpenses] = useState<number>(0);
  const [routeExpensesNotes, setRouteExpensesNotes] = useState<string>('');

  // Get current date
  const todayDate = getLocalDateString();

  // Get current logger info
  const [currentUser, setCurrentUser] = useState<{ name: string; role: string }>({
    name: 'Empleado Demo',
    role: userRole || 'driver'
  });

  useEffect(() => {
    const saved = localStorage.getItem('qw_session');
    if (saved) {
      try {
        const session = JSON.parse(saved);
        if (session.user_name) {
          const matchedRole = userRole || session.user_role || 'driver';
          setCurrentUser({
            name: normalizeEmployeeName(session.user_name),
            role: matchedRole
          });
          const isManager = matchedRole === 'admin' || matchedRole === 'operator' || matchedRole === 'supervisor';
          setViewMode(isManager ? 'admin' : 'personal');
        }
      } catch (e) {}
    } else {
      const backupStr = localStorage.getItem('quality_water_session_backup');
      if (backupStr) {
        try {
          const backup = JSON.parse(backupStr);
          if (backup.userName) {
            const matchedRole = userRole || backup.currentRoleView || 'driver';
            setCurrentUser({
              name: normalizeEmployeeName(backup.userName),
              role: matchedRole
            });
            const isManager = matchedRole === 'admin' || matchedRole === 'operator' || matchedRole === 'supervisor';
            setViewMode(isManager ? 'admin' : 'personal');
          }
        } catch (_) {}
      }
    }
  }, [userRole]);

  useEffect(() => {
    if (userName || userRole) {
      const finalRole = userRole || currentUser.role || 'driver';
      const finalName = userName ? normalizeEmployeeName(userName) : currentUser.name;
      setCurrentUser({
        name: finalName,
        role: finalRole
      });
      const isManager = finalRole === 'admin' || finalRole === 'operator' || finalRole === 'supervisor';
      setViewMode(isManager ? 'admin' : 'personal');
    }
  }, [userName, userRole]);

  const getEffectiveEmployeeName = () => {
    const baseRole = getBaseRole();
    const activeRole = userRole || currentUser?.role || 'driver';
    if (baseRole === 'driver' && activeRole === 'operator') {
      return `${normalizeEmployeeName(userName || currentUser.name)} (Planta)`;
    }
    return normalizeEmployeeName(userName || currentUser.name);
  };

  const effectiveEmployeeName = getEffectiveEmployeeName();

  // Load all necessary info (employees, today's attendance, today's order sales)
  const loadData = async () => {
    setLoading(true);
    const today = getLocalDateString();
    
    try {
      // 1. Fetch all staff members (excluding customers/clients)
      const { data: empData, error: empError } = await supabase
        .from('employees')
        .select('*')
        .order('name');
      
      let driversList: Employee[] = [];
      if (empData) {
        driversList = empData.filter(e => 
          e.role !== 'client' && 
          e.role !== 'customer'
        ).map(e => ({
          ...e,
          name: normalizeEmployeeName(e.name)
        }));
        setEmployees(driversList);
      }

      // 2. Fetch daily attendance entries for today
      const { data: attData } = await supabase
        .from('daily_attendance')
        .select('id, user_name, work_date, check_in, break_start, break_end, check_out, last_location, created_at')
        .eq('work_date', today);

      const attendancesList = (attData || []).map((a: any) => ({
        ...a,
        user_name: normalizeEmployeeName(a.user_name),
        last_location: parseJsonFields(a.last_location)
      })) as AttendanceRecord[];
      setAttendances(attendancesList);

      // 3. Fetch today's orders delivered by these drivers
      // To ensure no sales are lost due to timezone differences, we fetch orders
      // from yesterday to tomorrow, and then we filter in JavaScript by matching
      // either the UTC date of the order, or its local date string, to today.
      const startOfYesterday = new Date(new Date(today).getTime() - 24 * 60 * 60 * 1000).toISOString().split('T')[0] + 'T00:00:00.000Z';
      const endOfTomorrow = new Date(new Date(today).getTime() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0] + 'T23:59:59.999Z';

      const [{ data: recentOrdersData }, { data: recoveredOrdersData }] = await Promise.all([
        supabase
          .from('orders')
          .select('*')
          .in('status', ['delivered', 'pending_payment'])
          .gte('created_at', startOfYesterday)
          .lte('created_at', endOfTomorrow),
        supabase
          .from('orders')
          .select('*')
          .eq('status', 'delivered')
          .or('items.ilike.%PAGO GARRAFONES FIADOS%,items.ilike.%ADEUDO LIQUIDADO%,items.ilike.%ADEUDO PARCIALMENTE RECAUDADO%')
          .order('created_at', { ascending: false })
          .limit(200)
      ]);

      const ordersMap = new Map<string, any>();
      (recentOrdersData || []).forEach(o => { if (o?.id) ordersMap.set(o.id, o); });
      (recoveredOrdersData || []).forEach(o => { if (o?.id && !ordersMap.has(o.id)) ordersMap.set(o.id, o); });
      const ordersData = Array.from(ordersMap.values());

      const salesSummary: Record<string, OrderItemSummary> = {};
      
      // Initialize for all drivers
      driversList.forEach(drv => {
        salesSummary[drv.name] = {
          driverName: drv.name,
          salesTotal: 0,
          ordersCount: 0,
          transferTotal: 0,
          transferOrdersCount: 0,
          loansTotal: 0,
          loansCount: 0,
          recoveredLoansTotal: 0,
          recoveredLoansCount: 0
        };
      });

      const localToday = getLocalDateString();
      const todayMx = new Date().toLocaleDateString('es-MX');
      if (ordersData.length > 0) {
        ordersData.forEach(o => {
          const itemsStr = String(o.items || '');
          const itemsLower = itemsStr.toLowerCase();
          const pmLower = String(o.payment_method || '').toLowerCase();

          // 1. Is this a recovered / paid loan?
          const isRecoveredLoan = 
            o.borrowed_paid === true ||
            itemsLower.includes('pago garrafones fiados') ||
            itemsLower.includes('[adeudo liquidado') ||
            itemsLower.includes('[adeudo parcialmente recaudado');

          // Match order date: either created today, OR it's a loan recovered today
          const orderUtcDate = o.created_at ? o.created_at.split('T')[0] : '';
          const orderLocalDate = o.created_at ? getLocalDateString(o.created_at) : '';
          
          const paidAtUtc = o.borrowed_paid_at ? o.borrowed_paid_at.split('T')[0] : '';
          const paidAtLocal = o.borrowed_paid_at ? getLocalDateString(o.borrowed_paid_at) : '';
          const updatedAtLocal = o.updated_at ? getLocalDateString(o.updated_at) : '';
          const isRecoveredToday = isRecoveredLoan && (
            paidAtUtc === today || 
            paidAtLocal === localToday || 
            itemsLower.includes(todayMx.toLowerCase()) ||
            itemsLower.includes(localToday) ||
            (!o.borrowed_paid_at && updatedAtLocal === localToday)
          );

          const isTodayOrder = (orderLocalDate === localToday) || (orderUtcDate === today && !orderLocalDate) || isRecoveredToday;
          
          if (!isTodayOrder) {
            return; // skip if it's from another day and not recovered today
          }

          let targetName = o.assigned_to_name;
          // Fallback tag extraction when assigned_to_name column was omitted by safeInsertOrder
          if (!targetName) {
            const assignedTagMatch = itemsStr.match(/\[(?:assigned_to_name|repartidor):\s*([^\]]+)\]/i);
            if (assignedTagMatch && assignedTagMatch[1]) {
              targetName = assignedTagMatch[1].trim();
            }
          }
          // If recovered today, check if a specific driver collected it
          const cobradoMatch = itemsStr.match(/\[COBRADO POR:\s*([^\]]+)\]/i);
          if (cobradoMatch && cobradoMatch[1] && isRecoveredToday) {
            targetName = cobradoMatch[1].trim();
          }
          // Default counter/local sales without driver to Mostrador
          if (!targetName && (o.source === 'local' || o.source === 'pos')) {
            targetName = 'Mostrador';
          }

          if (!targetName) return;
          const name = normalizeEmployeeName(targetName);

          if (!salesSummary[name]) {
            salesSummary[name] = {
              driverName: name,
              salesTotal: 0,
              ordersCount: 0,
              transferTotal: 0,
              transferOrdersCount: 0,
              loansTotal: 0,
              loansCount: 0,
              recoveredLoansTotal: 0,
              recoveredLoansCount: 0
            };
          }

          // 2. Is this a loan / credit that has NOT been collected yet?
          const isFalseBorrowed = itemsLower.includes('[is_borrowed: false]') && 
                                  !itemsLower.includes('prestado') && 
                                  !itemsLower.includes('fiado') && 
                                  !itemsLower.includes('(se debe)');

          const isLoan = !isRecoveredLoan && !isFalseBorrowed && (
            o.is_borrowed === true ||
            o.status === 'pending_payment' ||
            pmLower.includes('prestado') ||
            pmLower.includes('fiado') ||
            pmLower.includes('borrowed') ||
            pmLower.includes('crédito') ||
            pmLower.includes('credito') ||
            itemsLower.includes('garrafones prestados') ||
            itemsLower.includes('(se debe)') ||
            itemsLower.includes('[saldo pendiente]') ||
            itemsLower.includes('[is_borrowed: true]')
          );

          // 3. Is this a non-cash digital payment (transfer or card)?
          const isTransfer = 
            pmLower === 'transfer' || 
            pmLower === 'transferencia' ||
            itemsLower.includes('[método de pago: transfer]') || 
            itemsLower.includes('[método de pago: transferencia]') || 
            itemsLower.includes('[payment_method: transfer') ||
            itemsLower.includes('(transferencia)');

          const isCard =
            pmLower === 'card' ||
            pmLower === 'tarjeta' ||
            itemsLower.includes('[método de pago: tarjeta]') ||
            itemsLower.includes('[payment_method: card');

          const isCarryOverRemainder =
            itemsLower.includes('[saldo restante fiado') ||
            itemsLower.includes('[saldo restante del adeudo]');

          if (isRecoveredLoan) {
            if (!isRecoveredToday) {
              return; // Loan created today and recovered another day, or already handled
            }
            if (isTransfer || isCard) {
              // Loan recovered via bank transfer/card does not add physical cash to driver hand
              salesSummary[name].transferTotal += Number(o.total_price || 0);
              salesSummary[name].transferOrdersCount += 1;
            } else {
              // Cash recovered loans are tracked in their own category and added to cash to deliver
              salesSummary[name].recoveredLoansTotal += Number(o.total_price || 0);
              salesSummary[name].recoveredLoansCount += 1;
            }
          } else if (isLoan) {
            // Strict rule: Unpaid loans MUST NOT be added to cash sales, and carry-over remainders from partial payments are not new loans given today
            if (!isCarryOverRemainder) {
              salesSummary[name].loansTotal += Number(o.total_price || 0);
              salesSummary[name].loansCount += 1;
            }
          } else if (isTransfer || isCard) {
            // Transfers and card payments go directly to bank account, not to driver cash
            salesSummary[name].transferTotal += Number(o.total_price || 0);
            salesSummary[name].transferOrdersCount += 1;
          } else {
            // Genuine cash sales
            salesSummary[name].salesTotal += Number(o.total_price || 0);
            salesSummary[name].ordersCount += 1;
          }
        });
      }
      setTodaySales(salesSummary);

      // 4. Find if there is a session for the currently logged-in driver employee
      const loggedInDriverName = currentUser.name;
      const driverAttendance = attendancesList.find(a => namesMatch(a.user_name, loggedInDriverName));
      setActiveDriverSession(driverAttendance || null);

    } catch (e) {
      console.warn('Error fetching cash float dashboard data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    // Setup realtime subscription
    const channel = supabase
      .channel('cash_float_sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_attendance' }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        loadData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUser.name, userRole]);

  // Assign starting cash float to a driver (Upserts attendance entry with custom metadata)
  const handleAssignFloat = async (employeeName: string, amount: number) => {
    setActionLoading(true);
    const today = getLocalDateString();

    try {
      // Find existing attendance by retrieving today's records and matching flexibly
      const { data: todayAtt } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);

      const existing = (todayAtt || []).find(a => namesMatch(a.user_name, employeeName));

      const existingLocation = parseJsonFields(existing?.last_location);

      const targetEmp = employees.find(e => namesMatch(e.name, employeeName));
      const targetUserId = targetEmp?.id || targetEmp?.user_id || null;
      let targetUserRole = targetEmp?.role || 'driver';

      // Normalizar roles para las alertas en tiempo real
      const normRole = targetUserRole.toLowerCase().trim();
      if (normRole === 'administrador' || normRole === 'admin') {
        targetUserRole = 'driver'; // Los administradores que reciben fondos actúan como repartidores
      } else if (normRole === 'operador' || normRole === 'planta' || normRole === 'operator') {
        targetUserRole = 'operator';
      } else {
        targetUserRole = 'driver';
      }

      const activeRoleOnRecord = (existing as any)?.user_role || targetUserRole; // 'driver' or 'operator'
      const timestamp = new Date().toISOString();
      let updatedLocation = { ...existingLocation };

      const syncedTrips = getSyncedTrips(existingLocation);
      if (activeRoleOnRecord === 'operator') {
        updatedLocation.operator_session = {
          ...(existingLocation.operator_session || {}),
          cash_float: amount,
          cash_closed: false,
          cash_assigned_at: timestamp
        };
      } else {
        updatedLocation.driver_session = {
          ...(existingLocation.driver_session || {}),
          cash_float: amount,
          cash_closed: false,
          cash_assigned_at: timestamp,
          trips: syncedTrips
        };
        updatedLocation.trips = syncedTrips;
      }

      // Keep root keys updated for backwards compatibility
      updatedLocation.cash_float = amount;
      updatedLocation.cash_closed = false;
      updatedLocation.cash_assigned_at = timestamp;

      let { error } = await supabase
        .from('daily_attendance')
        .upsert(
          {
            ...(existing || {}),
            user_name: existing?.user_name || employeeName,
            work_date: today,
            user_role: targetUserRole,
            last_location: updatedLocation
          },
          { onConflict: 'user_name, work_date' }
        );

      if (error) {
        if (error.message && (error.message.includes('user_role') || error.message.includes('column'))) {
          const retryResult = await supabase
            .from('daily_attendance')
            .upsert(
              {
                ...(existing || {}),
                user_name: existing?.user_name || employeeName,
                work_date: today,
                last_location: updatedLocation
              },
              { onConflict: 'user_name, work_date' }
            );
          error = retryResult.error;
        }
      }

      if (error) throw error;

      // Add notifications for both the target employee role and the admin
      await supabase.from('notifications_log').insert([
        {
          title: '💲 Fondo de Caja Recibido',
          message: `Hola ${employeeName}, se te ha asignado un fondo de caja de $${amount} pesos para iniciar tu jornada de hoy.`,
          type: 'finance',
          user_role: targetUserRole === 'driver' && targetUserId ? `driver_${targetUserId}` : targetUserRole,
          is_read: false
        },
        {
          title: '💲 Fondo de Caja Asignado',
          message: `Fondo de caja de $${amount} pesos asignado a ${employeeName} (${targetUserRole === 'operator' ? 'Planta' : 'Repartidor'}).`,
          type: 'finance',
          user_role: 'admin',
          is_read: false
        }
      ]);

      await loadData();
      setSelectedDriverForFloat(null);
      setAssignedSuccessModal({ employeeName, amount });
    } catch (e: any) {
      if (e.message && (e.message.includes('user_role') || e.message.includes('column'))) {
        alert(
          'Falta la columna "user_role" en la tabla "daily_attendance" de tu base de datos Supabase.\n\n' +
          'Para solucionarlo de inmediato de forma 100% segura:\n\n' +
          '1. Abre tu panel de Supabase -> SQL Editor\n' +
          '2. Crea una pestaña nueva pulsando "+ New Query"\n' +
          '3. Copia y pega EXACTAMENTE esta línea:\n\n' +
          '   ALTER TABLE public.daily_attendance ADD COLUMN IF NOT EXISTS user_role TEXT;\n' +
          '   NOTIFY pgrst, \'reload schema\';\n\n' +
          '4. Haz clic en "RUN" abajo a la derecha.\n\n' +
          '¡Con eso se soluciona de inmediato! Recarga la app después de correr el script.'
        );
      } else {
        alert('Error al asignar fondo: ' + e.message);
      }
    } finally {
      setActionLoading(false);
    }
  };

  // Close shift cash drawer
  const handleCloseCashDrawer = async (
    employeeName: string, 
    floatAmount: number, 
    salesAmount: number, 
    ordersCount?: number,
    recoveredLoansAmount: number = 0,
    loansDeliveredAmount: number = 0,
    transferAmount: number = 0,
    transferOrdersCount: number = 0,
    expensesAmount: number = 0,
    expensesNotes: string = ''
  ) => {
    setActionLoading(true);
    const today = getLocalDateString();
    
    const cleanFloatAmount = isNaN(floatAmount) ? 0 : floatAmount;
    const cleanSalesAmount = isNaN(salesAmount) ? 0 : salesAmount;
    const cleanRecoveredLoans = isNaN(Number(recoveredLoansAmount)) ? 0 : Number(recoveredLoansAmount);
    const cleanLoansDelivered = isNaN(Number(loansDeliveredAmount)) ? 0 : Number(loansDeliveredAmount);
    const cleanTransferAmount = isNaN(Number(transferAmount)) ? 0 : Number(transferAmount);
    const cleanTransferOrdersCount = isNaN(Number(transferOrdersCount)) ? 0 : Number(transferOrdersCount);
    const cleanOrdersCount = (ordersCount !== undefined && !isNaN(ordersCount)) ? ordersCount : (Number(selectedDriverForClose?.orders_count || 0) || 0);
    const cleanExpensesAmount = isNaN(Number(expensesAmount)) ? 0 : Number(expensesAmount);
    const totalToDeliver = Math.max(0, cleanFloatAmount + cleanSalesAmount + cleanRecoveredLoans - cleanExpensesAmount);

    try {
      const { data: todayAtt } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);

      const existing = (todayAtt || []).find(a => namesMatch(a.user_name, employeeName));

      const existingLocation = parseJsonFields(existing?.last_location);
      const targetEmp = employees.find(e => namesMatch(e.name, employeeName));
      const targetUserId = targetEmp?.id || targetEmp?.user_id || null;
      let targetUserRole = targetEmp?.role || 'driver';

      // Normalizar roles para las alertas en tiempo real
      const normRole = targetUserRole.toLowerCase().trim();
      if (normRole === 'administrador' || normRole === 'admin') {
        targetUserRole = 'driver'; // Los administradores que reciben fondos actúan como repartidores
      } else if (normRole === 'operador' || normRole === 'planta' || normRole === 'operator') {
        targetUserRole = 'operator';
      } else {
        targetUserRole = 'driver';
      }

      const activeRoleOnRecord = (existing as any)?.user_role || targetUserRole; // 'driver' or 'operator'
      const timestamp = new Date().toISOString();

      const syncedTrips = getSyncedTrips(existingLocation);
      const sessionCloseData = {
        cash_float: cleanFloatAmount,
        cash_closed: true,
        cash_closed_at: timestamp,
        cash_sales_total: cleanSalesAmount,
        cash_recovered_loans: cleanRecoveredLoans,
        cash_loans_delivered: cleanLoansDelivered,
        cash_transfer_total: cleanTransferAmount,
        cash_transfer_orders_count: cleanTransferOrdersCount,
        cash_orders_count: cleanOrdersCount,
        cash_expenses: cleanExpensesAmount,
        cash_expenses_notes: expensesNotes,
        cash_total_to_deliver: totalToDeliver,
        closed_by_role: currentUser.role,
        closed_by_name: currentUser.name,
        cash_approved: false,
        cash_approved_at: null,
        cash_approved_by: null,
        trips: activeRoleOnRecord === 'operator' ? (existingLocation.operator_session?.trips || []) : syncedTrips
      };

      let updatedLocation = { ...existingLocation };
      if (activeRoleOnRecord === 'operator') {
        updatedLocation.operator_session = sessionCloseData;
      } else {
        updatedLocation.driver_session = sessionCloseData;
        updatedLocation.trips = syncedTrips;
      }

      // Also copy to root for backwards compatibility and easy admin overview
      updatedLocation.cash_float = cleanFloatAmount;
      updatedLocation.cash_closed = true;
      updatedLocation.cash_closed_at = timestamp;
      updatedLocation.cash_sales_total = cleanSalesAmount;
      updatedLocation.cash_recovered_loans = cleanRecoveredLoans;
      updatedLocation.cash_loans_delivered = cleanLoansDelivered;
      updatedLocation.cash_transfer_total = cleanTransferAmount;
      updatedLocation.cash_transfer_orders_count = cleanTransferOrdersCount;
      updatedLocation.cash_orders_count = cleanOrdersCount;
      updatedLocation.cash_expenses = cleanExpensesAmount;
      updatedLocation.cash_expenses_notes = expensesNotes;
      updatedLocation.cash_total_to_deliver = totalToDeliver;
      updatedLocation.closed_by_role = currentUser.role;
      updatedLocation.closed_by_name = currentUser.name;
      
      // Reset supervisor cash approval fields for a fresh closure
      updatedLocation.cash_approved = false;
      updatedLocation.cash_approved_at = null;
      updatedLocation.cash_approved_by = null;

      // Also set check_out timestamp if closing cash itself is treated as check_out
      const fieldsToUpdate: any = {
        ...(existing || {}),
        user_name: existing?.user_name || employeeName,
        work_date: today,
        user_role: targetUserRole,
        last_location: updatedLocation,
        supervisor_cash_approved: false,
        supervisor_cash_approved_at: null,
        supervisor_cash_approved_by: null
      };

      // If the driver closes it, automatically log a check_out if there wasn't one
      if (!existing?.check_out) {
        fieldsToUpdate.check_out = new Date().toISOString();
      }

      let { error } = await supabase
        .from('daily_attendance')
        .upsert(fieldsToUpdate, { onConflict: 'user_name, work_date' });

      if (error) {
        if (error.message && (error.message.includes('supervisor_cash_approved') || error.message.includes('column'))) {
          const { supervisor_cash_approved, supervisor_cash_approved_at, supervisor_cash_approved_by, ...tempFields } = fieldsToUpdate;
          let retryResult = await supabase
            .from('daily_attendance')
            .upsert(tempFields, { onConflict: 'user_name, work_date' });
          error = retryResult.error;
        }
      }

      if (error) {
        if (error.message && (error.message.includes('user_role') || error.message.includes('column'))) {
          const { user_role, supervisor_cash_approved, supervisor_cash_approved_at, supervisor_cash_approved_by, ...cleanFields } = fieldsToUpdate;
          const retryResult = await supabase
            .from('daily_attendance')
            .upsert(cleanFields, { onConflict: 'user_name, work_date' });
          error = retryResult.error;
        }
      }

      if (error) throw error;

      // Log notifications for target employee, admin and supervisor (non-blocking)
      try {
        await supabase.from('notifications_log').insert([
          {
            title: '📌 Caja Cerrada y Liquidada',
            message: `Tu caja ha sido cerrada con éxito. Total liquidado: $${totalToDeliver} pesos (Fondo: $${cleanFloatAmount} + Ventas: $${cleanSalesAmount}).`,
            type: 'finance',
            user_role: targetUserRole === 'driver' && targetUserId ? `driver_${targetUserId}` : targetUserRole,
            is_read: false
          },
          {
            title: '🚨 Cierre de Caja Realizado',
            message: `Arqueo y liquidación completados para ${employeeName}. Total entregado: $${totalToDeliver} pesos (Fondo: $${cleanFloatAmount} + Ventas: $${cleanSalesAmount}).`,
            type: 'finance',
            user_role: 'admin',
            is_read: false
          },
          {
            title: '🚨 Cierre de Caja Realizado',
            message: `Arqueo y liquidación completados para ${employeeName}. Total entregado: $${totalToDeliver} pesos (Fondo: $${cleanFloatAmount} + Ventas: $${cleanSalesAmount}).`,
            type: 'finance',
            user_role: 'supervisor',
            is_read: false
          }
        ]);
      } catch (notifErr) {
        console.warn('No se pudo registrar notificación (no crítico):', notifErr);
      }

      await loadData();
      setSelectedDriverForClose(null);
      alert(`¡Cierre exitoso para ${employeeName}! Caja cerrada debidamente.`);
    } catch (e: any) {
      alert('Error en cierre de caja: ' + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Perform global cash register close (corte global de caja) for all employees today
  const handleGlobalCashClose = async () => {
    if (!(await appConfirm('¿Estás seguro de realizar el corte de caja GLOBAL de hoy? Esto cerrará y liquidará la sesión de todos los empleados y operadores que iniciaron jornada.', { title: 'Corte de Caja Global', confirmLabel: 'Sí, realizar corte' }))) return;
    
    setActionLoading(true);
    const today = getLocalDateString();
    
    try {
      // 1. Fetch all attendance logs of today
      const { data: attData, error: attErr } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);
        
      if (attErr) throw attErr;

      if (!attData || attData.length === 0) {
        alert('No hay ninguna jornada activa u operaciones registradas el día de hoy para poder realizar el corte global.');
        return;
      }

      let closedCount = 0;
      const notificationsToInsert = [];

      for (const att of attData) {
        const lastLoc = parseJsonFields(att.last_location);
        const sessionObj = lastLoc.driver_session || lastLoc.operator_session || lastLoc;
        const floatAmount = sessionObj.cash_float !== undefined
          ? Number(sessionObj.cash_float)
          : (lastLoc.cash_float !== undefined ? Number(lastLoc.cash_float) : null);
        const isClosed = Boolean(
          lastLoc.cash_closed === true ||
          lastLoc.driver_session?.cash_closed === true ||
          lastLoc.operator_session?.cash_closed === true
        );

        // Skip if already closed, or if they don't even have a cash float assigned (meaning session was never opened)
        if (isClosed || floatAmount === null) {
          continue;
        }

        // Calculate sales total for this specific employee (including cash recovered loans)
        const sales = getDriverSalesObj(att.user_name);
        const totalToDeliver = floatAmount + sales.salesTotal + sales.recoveredLoansTotal;
        const closedAt = new Date().toISOString();
        const syncedTrips = getSyncedTrips(lastLoc);

        const globalCloseFields = {
          cash_float: floatAmount,
          cash_closed: true,
          cash_closed_at: closedAt,
          cash_sales_total: sales.salesTotal,
          cash_recovered_loans: sales.recoveredLoansTotal,
          cash_loans_delivered: sales.loansTotal,
          cash_transfer_total: sales.transferTotal,
          cash_transfer_orders_count: sales.transferOrdersCount,
          cash_orders_count: sales.ordersCount,
          cash_total_to_deliver: totalToDeliver,
          closed_by_role: currentUser.role,
          closed_by_name: currentUser.name,
          trips: syncedTrips
        };

        const updatedLocation: any = {
          ...lastLoc,
          ...globalCloseFields
        };
        if (lastLoc.driver_session || att.user_role !== 'operator') {
          updatedLocation.driver_session = {
            ...(lastLoc.driver_session || {}),
            ...globalCloseFields
          };
        }
        if (lastLoc.operator_session || att.user_role === 'operator') {
          updatedLocation.operator_session = {
            ...(lastLoc.operator_session || {}),
            ...globalCloseFields
          };
        }

        const fieldsToUpdate: any = {
          ...att,
          last_location: updatedLocation
        };

        // If they hadn't checked out yet, automatically set a check_out timestamp
        if (!att.check_out) {
          fieldsToUpdate.check_out = new Date().toISOString();
        }

        const { error: updateError } = await supabase
          .from('daily_attendance')
          .upsert(fieldsToUpdate, { onConflict: 'user_name, work_date' });

        if (!updateError) {
          closedCount++;
          
          notificationsToInsert.push({
            title: '📌 Caja Cerrada (Corte Global)',
            message: `Tu caja ha sido cerrada por el Administrador en corte global. Total: $${totalToDeliver} (Fondo: $${floatAmount} + Ventas: $${sales.salesTotal}).`,
            type: 'finance',
            user_role: (att.user_role === 'driver' || !att.user_role) && att.user_id ? `driver_${att.user_id}` : (att.user_role || 'driver'),
            is_read: false
          });
        }
      }

      if (closedCount > 0) {
        notificationsToInsert.push({
          title: '🚨 Corte Global Realizado',
          message: `El Administrador realizó un cierre general y arqueo completo de ${closedCount} cajas el día de hoy.`,
          type: 'finance',
          user_role: 'admin',
          is_read: false
        });

        await supabase.from('notifications_log').insert(notificationsToInsert);

        await loadData();
        alert(`¡Corte Global completado con éxito! Se cerraron y liquidaron ${closedCount} cajas de empleados.`);
      } else {
        alert('Todas las cajas activas de hoy ya estaban cerradas.');
      }
    } catch (e: any) {
      alert('Error en corte de caja global: ' + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Export a consolidated daily balance PDF for all employees and overall flows
  const handleExportGlobalPDF = () => {
    const todayDate = new Date().toLocaleDateString('es-MX', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    
    const columns = ['Empleado', 'Estatus', 'Fondo Inicial', 'Ventas del Día', 'Pedidos', 'Efectivo a Entregar'];
    
    const data = driversStatusData.map(d => {
      const statusStr = d.is_closed ? 'CERRADA' : d.cash_float !== null ? 'ABIERTA' : 'SIN INICIAR';
      const roleStr = d.role === 'admin' ? 'Admin' : d.role === 'operator' ? 'Planta' : 'Repartidor';
      return [
        `${d.name} (${roleStr})`,
        statusStr,
        d.cash_float !== null ? `$${Number(d.cash_float).toFixed(2)}` : '$0.00',
        `$${Number(d.sales_total).toFixed(2)}`,
        `${d.orders_count} ped.`,
        `$${Number(d.total_to_deliver).toFixed(2)}`
      ];
    });

    data.push(['', '', '', '', '', '']); // space row
    data.push(['RESUMEN DE CAPITAL CONSOLIDADO', '', '', '', '', '']);
    data.push(['Total Fondos Asignados', '', '', '', '', `$${assignedFloatsTotal.toFixed(2)}`]);
    data.push(['Total Ventas RegistradasToday', '', '', '', '', `$${registeredSalesTotal.toFixed(2)}`]);
    data.push(['Total Efectivo Recaudado (Cierres)', '', '', '', '', `$${collectedTotal.toFixed(2)}`]);
    data.push(['Total Flotante Pendiente', '', '', '', '', `$${activeInPlayTotal.toFixed(2)}`]);
    data.push(['GRAN TOTAL PATRIMONIAL DIARIO', '', '', '', '', `$${(assignedFloatsTotal + registeredSalesTotal).toFixed(2)}`]);

    exportToPDF({
      title: 'Reporte Global de Cortes de Caja',
      subtitle: `QualityWater Purificadora - Consolidado Diario - Fecha: ${todayDate}`,
      columns,
      data,
      filename: `Reporte_Global_Cortes_${getLocalDateString()}`
    });
  };

  const handleExportGlobalExcel = () => {
    try {
      const todayDate = new Date().toLocaleDateString('es-MX', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
      const columns = ['Empleado', 'Estatus', 'Fondo Inicial', 'Ventas del Día', 'Pedidos', 'Efectivo a Entregar'];
      const data = driversStatusData.map(d => {
        const statusStr = d.is_closed ? 'CERRADA' : d.cash_float !== null ? 'ABIERTA' : 'SIN INICIAR';
        const roleStr = d.role === 'admin' ? 'Admin' : d.role === 'operator' ? 'Planta' : 'Repartidor';
        return [
          `${d.name} (${roleStr})`,
          statusStr,
          d.cash_float !== null ? Number(d.cash_float).toFixed(2) : '0.00',
          Number(d.sales_total).toFixed(2),
          d.orders_count,
          Number(d.total_to_deliver).toFixed(2)
        ];
      });

      data.push(['', '', '', '', '', '']);
      data.push(['RESUMEN DE CAPITAL CONSOLIDADO', '', '', '', '', '']);
      data.push(['Total Fondos Asignados', '', '', '', '', assignedFloatsTotal.toFixed(2)]);
      data.push(['Total Ventas Registradas Today', '', '', '', '', registeredSalesTotal.toFixed(2)]);
      data.push(['Total Efectivo Recaudado (Cierres)', '', '', '', '', collectedTotal.toFixed(2)]);
      data.push(['Total Flotante Pendiente', '', '', '', '', activeInPlayTotal.toFixed(2)]);
      data.push(['GRAN TOTAL PATRIMONIAL DIARIO', '', '', '', '', (assignedFloatsTotal + registeredSalesTotal).toFixed(2)]);

      const csvContent = [
        columns.join(','),
        ...data.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      ].join('\n');

      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Reporte_Global_Cortes_${getLocalDateString()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (e: any) {
      console.error(e);
    }
  };

  const handleExportReceiptExcel = (driverData: any) => {
    try {
      const isClosed = !!driverData.is_closed || !!driverData.closed_at;
      const statusLabel = isClosed ? 'Cerrada / Liquidada' : 'Caja Abierta (Sesión Activa)';
      const closeTimeStr = isClosed 
        ? new Date(driverData.closed_at || '').toLocaleString() 
        : 'Borrador (Sesión en Curso)';

      const columns = ['Concepto', 'Detalle'];
      const data = [
        ['Empleado', `${driverData.name}`],
        ['Fondo de Caja (Inicio)', `$${Number(driverData.cash_float || 0).toFixed(2)} pesos`],
        ['Ventas del Día (Entregas)', `$${Number(driverData.sales_total || 0).toFixed(2)} pesos`],
        ['Total de Entregas Realizadas', `${driverData.orders_count || 0} pedidos`],
        ['Monto Total Neto a Entregar', `$${Number(driverData.total_to_deliver || 0).toFixed(2)} pesos`],
        ['Estatus de Caja', statusLabel],
        ['Fecha de Cierre / Reporte', closeTimeStr],
        ['Firmado por', `${driverData.name} (Empleado)`],
        ['Recibido por', `${driverData.closed_by_name || 'Administrador (Pendiente)'}`],
      ];

      const csvContent = [
        columns.join(','),
        ...data.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      ].join('\n');

      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Comprobante_Cierre_${driverData.name.replace(/\s+/g, '_')}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (e: any) {
      console.error(e);
    }
  };

  // Re-open Cash drawer (Admin lock toggle)
  const handleReopenCashDrawer = async (employeeName: string) => {
    if (!(await appConfirm(`¿Estás seguro de reabrir la caja de ${employeeName}?`, { title: 'Reabrir Caja', confirmLabel: 'Sí, reabrir' }))) return;
    setActionLoading(true);
    const today = getLocalDateString();

    try {
      const { data: todayAtt } = await supabase
        .from('daily_attendance')
        .select('id, user_name, work_date, check_in, break_start, break_end, check_out, last_location, created_at')
        .eq('work_date', today);

      const existing = (todayAtt || []).find(a => namesMatch(a.user_name, employeeName));

      const existingLocation = parseJsonFields(existing?.last_location);
      const reopenedAt = new Date().toISOString();
      const updatedLocation: any = {
        ...existingLocation,
        cash_closed: false,
        cash_reopened_at: reopenedAt,
        cash_reopened_by: currentUser.name
      };
      if (existingLocation.driver_session) {
        updatedLocation.driver_session = {
          ...existingLocation.driver_session,
          cash_closed: false,
          cash_reopened_at: reopenedAt,
          cash_reopened_by: currentUser.name
        };
      }
      if (existingLocation.operator_session) {
        updatedLocation.operator_session = {
          ...existingLocation.operator_session,
          cash_closed: false,
          cash_reopened_at: reopenedAt,
          cash_reopened_by: currentUser.name
        };
      }

      const targetEmp = employees.find(e => namesMatch(e.name, employeeName));
      let targetUserRole = targetEmp?.role || 'driver';

      // Normalizar roles para las alertas en tiempo real
      const normRole = targetUserRole.toLowerCase().trim();
      if (normRole === 'administrador' || normRole === 'admin') {
        targetUserRole = 'driver'; // Los administradores que reciben fondos actúan como repartidores
      } else if (normRole === 'operador' || normRole === 'planta' || normRole === 'operator') {
        targetUserRole = 'operator';
      } else {
        targetUserRole = 'driver';
      }

      let { error } = await supabase
        .from('daily_attendance')
        .upsert({
          ...(existing || {}),
          user_name: existing?.user_name || employeeName,
          work_date: today,
          user_role: targetUserRole,
          last_location: updatedLocation
        }, { onConflict: 'user_name, work_date' });

      if (error) {
        if (error.message && (error.message.includes('user_role') || error.message.includes('column'))) {
          const retryResult = await supabase
            .from('daily_attendance')
            .upsert({
              ...(existing || {}),
              user_name: existing?.user_name || employeeName,
              work_date: today,
              last_location: updatedLocation
            }, { onConflict: 'user_name, work_date' });
          error = retryResult.error;
        }
      }

      if (error) throw error;
      await loadData();
    } catch (e: any) {
      alert('Error al reabrir caja: ' + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Delete/Revert assigned cash float
  const handleDeleteFloat = async (employeeName: string) => {
    if (!(await appConfirm(`¿Estás seguro de eliminar el fondo de caja asignado a ${employeeName}?`, { title: 'Eliminar Fondo de Caja', confirmLabel: 'Sí, eliminar', destructive: true }))) return;
    setActionLoading(true);
    const today = getLocalDateString();

    try {
      // Find existing attendance by retrieving today's records and matching flexibly
      const { data: todayAtt, error: findError } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);

      if (findError) throw findError;

      const existing = (todayAtt || []).find(a => namesMatch(a.user_name, employeeName));

      if (existing) {
        const hasAttendance = !!(existing.check_in || existing.break_start || existing.break_end || existing.check_out);

        if (hasAttendance) {
          console.log(`Preserving attendance, only clearing cash float fields for ${employeeName}`);
          const lastLocObj = parseJsonFields(existing.last_location);
          const updatedLocation: any = { ...lastLocObj };
          delete updatedLocation.cash_float;
          delete updatedLocation.cash_closed;
          delete updatedLocation.cash_closed_at;
          delete updatedLocation.cash_sales_total;
          delete updatedLocation.cash_orders_count;
          delete updatedLocation.cash_total_to_deliver;
          delete updatedLocation.closed_by_role;
          delete updatedLocation.closed_by_name;
          if (updatedLocation.driver_session) {
            const ds = { ...updatedLocation.driver_session };
            delete ds.cash_float;
            delete ds.cash_closed;
            delete ds.cash_closed_at;
            delete ds.cash_sales_total;
            delete ds.cash_orders_count;
            delete ds.cash_total_to_deliver;
            delete ds.closed_by_role;
            delete ds.closed_by_name;
            updatedLocation.driver_session = ds;
          }
          if (updatedLocation.operator_session) {
            const os = { ...updatedLocation.operator_session };
            delete os.cash_float;
            delete os.cash_closed;
            delete os.cash_closed_at;
            delete os.cash_sales_total;
            delete os.cash_orders_count;
            delete os.cash_total_to_deliver;
            delete os.closed_by_role;
            delete os.closed_by_name;
            updatedLocation.operator_session = os;
          }

          const { error: updateError } = await supabase
            .from('daily_attendance')
            .update({
              last_location: updatedLocation
            })
            .eq('id', existing.id);

          if (updateError) throw updateError;
        } else {
          console.log(`Deleting row completely for ${employeeName} since there is no attendance`);
          const { error: deleteError } = await supabase
            .from('daily_attendance')
            .delete()
            .eq('id', existing.id);
          
          if (deleteError) {
            console.error('Delete error, trying alternative delete by unique tuple:', deleteError);
            const { error: altDeleteError } = await supabase
              .from('daily_attendance')
              .delete()
              .eq('user_name', employeeName)
              .eq('work_date', today);
            
            if (altDeleteError) throw altDeleteError;
          }
        }


        // Add notification for safety (both employee and admin)
        const targetEmp = employees.find(e => namesMatch(e.name, employeeName));
        const targetUserId = targetEmp?.id || targetEmp?.user_id || null;
        let targetUserRole = targetEmp?.role || 'driver';
        const normRole = targetUserRole.toLowerCase().trim();
        if (normRole === 'administrador' || normRole === 'admin') {
          targetUserRole = 'driver';
        } else if (normRole === 'operador' || normRole === 'planta' || normRole === 'operator') {
          targetUserRole = 'operator';
        } else {
          targetUserRole = 'driver';
        }

        await supabase.from('notifications_log').insert([
          {
            title: '🚫 Fondo de Caja Revertido',
            message: `El fondo de caja asignado para hoy a ${employeeName} ha sido cancelado por el administrador.`,
            type: 'finance',
            user_role: targetUserRole === 'driver' && targetUserId ? `driver_${targetUserId}` : targetUserRole,
            is_read: false
          },
          {
            title: '🚫 Fondo de Caja Revertido',
            message: `Fondo de caja cancelado para ${employeeName}.`,
            type: 'finance',
            user_role: 'admin',
            is_read: false
          }
        ]);
      }

      await loadData();
      alert(`Fondo de caja para ${employeeName} eliminado exitosamente.`);
    } catch (e: any) {
      alert('Error al desactivar el fondo de caja: ' + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Helper to reopen a driver's closed cash session / workday
  const handleReopenDriverSession = async (employeeName: string) => {
    if (!(await appConfirm(`¿Estás seguro de reabrir la caja/turno de hoy para ${employeeName}? Esto le permitirá realizar nuevos viajes o ventas.`, { title: 'Reabrir Turno', confirmLabel: 'Sí, reabrir turno' }))) return;
    setActionLoading(true);
    const today = getLocalDateString();
    try {
      const { data: todayAtt, error: findError } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);

      if (findError) throw findError;

      const existing = (todayAtt || []).find(a => namesMatch(a.user_name, employeeName));
      if (!existing) {
        alert('No se encontró ningún registro de asistencia para este empleado hoy.');
        return;
      }

      const lastLocObj = parseJsonFields(existing.last_location);
      const updatedLocation: any = {
        ...lastLocObj,
        cash_closed: false,
        cash_closed_at: null,
        cash_closed_by_name: null,
        cash_closed_by_role: null,
        cash_approved: false,
        cash_approved_at: null,
        cash_approved_by: null
      };
      if (lastLocObj.driver_session) {
        updatedLocation.driver_session = {
          ...lastLocObj.driver_session,
          cash_closed: false,
          cash_closed_at: null,
          cash_closed_by_name: null,
          cash_closed_by_role: null,
          cash_approved: false,
          cash_approved_at: null,
          cash_approved_by: null
        };
      }
      if (lastLocObj.operator_session) {
        updatedLocation.operator_session = {
          ...lastLocObj.operator_session,
          cash_closed: false,
          cash_closed_at: null,
          cash_closed_by_name: null,
          cash_closed_by_role: null,
          cash_approved: false,
          cash_approved_at: null,
          cash_approved_by: null
        };
      }

      let { error: updateError } = await supabase
        .from('daily_attendance')
        .update({
          check_out: null,
          last_location: updatedLocation,
          supervisor_cash_approved: false,
          supervisor_cash_approved_at: null,
          supervisor_cash_approved_by: null
        })
        .eq('id', existing.id);

      if (updateError && (updateError.message?.includes('supervisor_cash_approved') || updateError.message?.includes('column'))) {
        const retryRes = await supabase
          .from('daily_attendance')
          .update({
            check_out: null,
            last_location: updatedLocation
          })
          .eq('id', existing.id);
        updateError = retryRes.error;
      }

      if (updateError) throw updateError;

      // Add notifications
      await supabase.from('notifications_log').insert([
        {
          title: '🔓 Caja/Turno Reabierto',
          message: `El administrador o supervisor reabrió tu caja de hoy. Puedes continuar con tus ventas y rutas de entrega.`,
          type: 'finance',
          user_role: (existing.user_role === 'driver' || !existing.user_role) && existing.user_id ? `driver_${existing.user_id}` : (existing.user_role || 'driver'),
          is_read: false
        },
        {
          title: '🔓 Caja/Turno Reabierto',
          message: `La caja de hoy de ${employeeName} fue reabierta por el administrador.`,
          type: 'finance',
          user_role: 'admin',
          is_read: false
        }
      ]);

      await loadData();
      alert(`🔓 ¡La caja/turno de ${employeeName} ha sido reabierta con éxito!`);
    } catch (e: any) {
      console.error('Error reopening session:', e);
      alert('Error al reabrir la caja: ' + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Helper to assign a new vehicle cargo trip/load of garrafones to a driver
  const handleAddDriverTrip = async (
    employeeName: string, 
    loadedQty: number,
    details?: {
      rosa?: number;
      azul?: number;
      deColor?: number;
      pequeno?: number;
      lavar?: number;
    }
  ) => {
    setActionLoading(true);
    const today = getLocalDateString();
    try {
      const { data: todayAtt } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);

      const existing = (todayAtt || []).find(a => namesMatch(a.user_name, employeeName));
      const existingLocation = parseJsonFields(existing?.last_location);
      
      const trips = getSyncedTrips(existingLocation);
      let updatedTrips = [...trips];
      const activeTripIndex = updatedTrips.findIndex((t: any) => t.status === 'active');
      
      if (activeTripIndex !== -1) {
        const activeTrip = updatedTrips[activeTripIndex];
        const confirmOption = await appConfirm(
          `🚚 El repartidor ${employeeName} ya tiene el Viaje #${activeTrip.trip_number} activo.\n\n` +
          `¿Deseas cerrar el Viaje #${activeTrip.trip_number} para despachar el nuevo Viaje #${trips.length + 1}?`,
          {
            title: 'Viaje Activo Detectado',
            confirmLabel: `Cerrar Viaje #${activeTrip.trip_number} y despachar`,
            cancelLabel: 'Agregar como recarga acumulativa',
            destructive: false
          }
        );

        if (confirmOption) {
          // Liquidar/Cerrar el viaje previo descontando vendidos (regulares + pequeños) y prestados
          const prevSoldRegular = Number(activeTrip.sold_qty) || 0;
          const prevSoldSmall = Number(activeTrip.sold_qty_pequeno) || 0;
          const prevBorrowed = Number(activeTrip.borrowed_qty) || 0;
          const prevLoaded = Number(activeTrip.loaded_qty) || 0;
          const prevUnsold = Math.max(0, prevLoaded - prevSoldRegular - prevSoldSmall - prevBorrowed);
          updatedTrips[activeTripIndex] = {
            ...activeTrip,
            status: 'closed',
            closed_at: new Date().toISOString(),
            returned_unsold_qty: activeTrip.returned_unsold_qty > 0 ? activeTrip.returned_unsold_qty : prevUnsold,
            returned_empty_qty: activeTrip.returned_empty_qty > 0 ? activeTrip.returned_empty_qty : (prevSoldRegular + prevSoldSmall)
          };
        }
      }

      const newTrip = {
        id: 'T-' + Math.floor(10000 + Math.random() * 90000),
        trip_number: trips.length + 1,
        loaded_qty: Number(loadedQty) || 20,
        loaded_qty_rosa: Number(details?.rosa || 0),
        loaded_qty_azul: Number(details?.azul || 0),
        loaded_qty_color: Number(details?.deColor || 0),
        loaded_qty_pequeno: Number(details?.pequeno || 0),
        loaded_qty_lavar: Number(details?.lavar || 0),
        returned_unsold_qty: 0,
        returned_empty_qty: 0,
        sold_qty: 0,
        status: 'active',
        loaded_at: new Date().toISOString()
      };

      const finalTrips = [...updatedTrips, newTrip];
      const updatedLocation: any = {
        ...existingLocation,
        trips: finalTrips
      };
      if (existingLocation.driver_session) {
        updatedLocation.driver_session = {
          ...existingLocation.driver_session,
          trips: finalTrips
        };
      }

      const targetEmp = employees.find(e => namesMatch(e.name, employeeName));
      let targetUserRole = targetEmp?.role || 'driver';
      const normRole = targetUserRole.toLowerCase().trim();
      if (normRole === 'administrador' || normRole === 'admin') {
        targetUserRole = 'driver';
      } else if (normRole === 'operador' || normRole === 'planta' || normRole === 'operator') {
        targetUserRole = 'operator';
      } else {
        targetUserRole = 'driver';
      }

      let { error } = await supabase
        .from('daily_attendance')
        .upsert({
          ...(existing || {}),
          user_name: existing?.user_name || employeeName,
          work_date: today,
          user_role: targetUserRole,
          last_location: updatedLocation
        }, { onConflict: 'user_name, work_date' });

      if (error && (error.message?.includes('user_role') || error.message?.includes('column'))) {
        const retryRes = await supabase
          .from('daily_attendance')
          .upsert({
            ...(existing || {}),
            user_name: existing?.user_name || employeeName,
            work_date: today,
            last_location: updatedLocation
          }, { onConflict: 'user_name, work_date' });
        error = retryRes.error;
      }

      if (error) throw error;
      
      let detailMsg = '';
      if (details) {
        const parts = [];
        if (details.rosa) parts.push(`${details.rosa} Rosas`);
        if (details.azul) parts.push(`${details.azul} Azules`);
        if (details.deColor) parts.push(`${details.deColor} De Color`);
        if (details.pequeno) parts.push(`${details.pequeno} Pequeños`);
        if (details.lavar) parts.push(`${details.lavar} A Lavar`);
        if (parts.length > 0) detailMsg = ` (${parts.join(', ')})`;
      }

      // Send notification alert
      await supabase.from('notifications_log').insert([{
        title: '🚚 Carga de Inventario registrada',
        message: `Se despachó un viaje de carga con ${loadedQty} garrafones${detailMsg} a ${employeeName}.`,
        type: 'delivery',
        user_role: targetUserRole === 'driver' && targetEmp?.id ? `driver_${targetEmp.id}` : targetUserRole,
        is_read: false
      }]);

      await loadData();
      alert(`¡Carga de ${loadedQty} garrafones${detailMsg} asignada con éxito a ${employeeName}!`);
    } catch (e: any) {
      alert('Error al asignar carga de viaje: ' + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Helper to reconcile/liquidate a route load trip when returning (calculates sold amount, registers wash returns)
  const handleReconcileDriverTrip = async (
    employeeName: string, 
    tripId: string, 
    unsoldQty: number, 
    emptyQty: number,
    unsoldPequenoQty = 0,
    emptyPequenoQty = 0
  ) => {
    setActionLoading(true);
    const today = getLocalDateString();
    try {
      const { data: todayAtt } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);

      const existing = (todayAtt || []).find(a => namesMatch(a.user_name, employeeName));
      if (!existing) throw new Error('No se encontró el registro de turno de hoy');

      const existingLocation = parseJsonFields(existing?.last_location);
      const trips = getSyncedTrips(existingLocation);
      
      const updatedTrips = trips.map((t: any) => {
        if (t.id === tripId) {
          const loadedPequeno = Number(t.loaded_qty_pequeno) || 0;
          const loadedRegular = Math.max(0, (Number(t.loaded_qty) || 0) - loadedPequeno);
          const borrowedPequeno = Number(t.borrowed_qty_pequeno) || 0;
          const borrowedRegular = t.borrowed_qty_regular !== undefined
            ? (Number(t.borrowed_qty_regular) || 0)
            : Math.max(0, (Number(t.borrowed_qty) || 0) - borrowedPequeno);

          const sold = Math.max(0, loadedRegular - Number(unsoldQty) - borrowedRegular);
          const soldPequeno = Math.max(0, loadedPequeno - Number(unsoldPequenoQty) - borrowedPequeno);
          return {
            ...t,
            returned_unsold_qty: Number(unsoldQty),
            returned_empty_qty: Number(emptyQty),
            sold_qty: sold,
            returned_unsold_pequeno: Number(unsoldPequenoQty),
            returned_empty_pequeno: Number(emptyPequenoQty),
            sold_qty_pequeno: soldPequeno,
            status: 'closed',
            closed_at: new Date().toISOString()
          };
        }
        return t;
      });

      const updatedLocation: any = {
        ...existingLocation,
        trips: updatedTrips
      };
      if (existingLocation.driver_session) {
        updatedLocation.driver_session = {
          ...existingLocation.driver_session,
          trips: updatedTrips
        };
      }

      const { error } = await supabase
        .from('daily_attendance')
        .upsert({
          ...existing,
          last_location: updatedLocation
        }, { onConflict: 'user_name, work_date' });

      if (error) throw error;

      await loadData();
      alert('¡Viaje en ruta liquidado con éxito! Se cuadraron los garrafones.');
    } catch (e: any) {
      alert('Error al liquidar viaje: ' + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Helper to delete/cancel a route trip log
  const handleDeleteDriverTrip = async (employeeName: string, tripId: string) => {
    if (!(await appConfirm('¿Estás seguro de eliminar este viaje de carga de la lista?', { title: 'Eliminar Viaje', confirmLabel: 'Sí, eliminar', destructive: true }))) return;
    setActionLoading(true);
    const today = getLocalDateString();
    try {
      const { data: todayAtt } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);

      const existing = (todayAtt || []).find(a => namesMatch(a.user_name, employeeName));
      if (!existing) throw new Error('No se encontró el registro');

      const existingLocation = parseJsonFields(existing?.last_location);
      const trips = getSyncedTrips(existingLocation);
      const updatedTrips = trips.filter((t: any) => t.id !== tripId);

      const updatedLocation: any = {
        ...existingLocation,
        trips: updatedTrips
      };
      if (existingLocation.driver_session) {
        updatedLocation.driver_session = {
          ...existingLocation.driver_session,
          trips: updatedTrips
        };
      }

      const { error } = await supabase
        .from('daily_attendance')
        .upsert({
          ...existing,
          last_location: updatedLocation
        }, { onConflict: 'user_name, work_date' });

      if (error) throw error;
      await loadData();
    } catch (e: any) {
      alert('Error al eliminar viaje: ' + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Bulk delete/reset selected cash float / entries
  const handleBulkDeleteFloat = async () => {
    if (selectedEmployees.length === 0) {
      alert('Por favor selecciona al menos un registro para borrar.');
      return;
    }

    const confirmMsg = `¿Estás seguro de eliminar el registro de fondo de caja, asistencia o asignación de los ${selectedEmployees.length} empleados seleccionados? Esto restablecerá su estado de caja y turno para hoy.`;
    if (!(await appConfirm(confirmMsg, { title: 'Borrado Masivo', confirmLabel: 'Sí, restablecer', destructive: true }))) return;

    setActionLoading(true);
    const today = getLocalDateString();

    try {
      // 1. Fetch all selected attendance records in a single query
      const { data: todayRecords, error: fetchError } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);

      if (fetchError) throw fetchError;

      const existingRecords = (todayRecords || []).filter(r =>
        selectedEmployees.some(sel => namesMatch(r.user_name, sel))
      );

      let countProcessed = 0;

      if (existingRecords && existingRecords.length > 0) {
        for (const r of existingRecords) {
          const hasAttendance = !!(r.check_in || r.break_start || r.break_end || r.check_out);
          if (hasAttendance) {
            console.log(`Preserving attendance during bulk reset, clearing only cash float for ${r.user_name}`);
            const lastLocObj = parseJsonFields(r.last_location);
            const updatedLocation: any = { ...lastLocObj };
            delete updatedLocation.cash_float;
            delete updatedLocation.cash_closed;
            delete updatedLocation.cash_closed_at;
            delete updatedLocation.cash_sales_total;
            delete updatedLocation.cash_orders_count;
            delete updatedLocation.cash_total_to_deliver;
            delete updatedLocation.closed_by_role;
            delete updatedLocation.closed_by_name;
            if (updatedLocation.driver_session) {
              const ds = { ...updatedLocation.driver_session };
              delete ds.cash_float;
              delete ds.cash_closed;
              delete ds.cash_closed_at;
              delete ds.cash_sales_total;
              delete ds.cash_orders_count;
              delete ds.cash_total_to_deliver;
              delete ds.closed_by_role;
              delete ds.closed_by_name;
              updatedLocation.driver_session = ds;
            }
            if (updatedLocation.operator_session) {
              const os = { ...updatedLocation.operator_session };
              delete os.cash_float;
              delete os.cash_closed;
              delete os.cash_closed_at;
              delete os.cash_sales_total;
              delete os.cash_orders_count;
              delete os.cash_total_to_deliver;
              delete os.closed_by_role;
              delete os.closed_by_name;
              updatedLocation.operator_session = os;
            }

            const { error: updateError } = await supabase
              .from('daily_attendance')
              .update({
                last_location: updatedLocation
              })
              .eq('id', r.id);
            if (updateError) throw updateError;
          } else {
            console.log(`Deleting row during bulk reset for ${r.user_name} since there is no attendance`);
            const { error: deleteError } = await supabase
              .from('daily_attendance')
              .delete()
              .eq('id', r.id);
            if (deleteError) throw deleteError;
          }
          countProcessed++;
        }
      }

      // Add a single notification reporting the action
      if (countProcessed > 0) {
        await supabase.from('notifications_log').insert([
          {
            title: '🚫 Borrado Masivo de Fondos',
            message: `El administrador eliminó o restableció los fondos/asistencias de ${countProcessed} empleado(s) seleccionados.`,
            type: 'finance',
            user_role: 'admin',
            is_read: false
          }
        ]);
      }

      setSelectedEmployees([]);
      await loadData();
      alert(`Se procesaron y eliminaron/restablecieron los registros de ${countProcessed} empleado(s).`);
    } catch (e: any) {
      alert('Error en el borrado masivo: ' + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Delete/reset all cash float / entries for today
  const handleResetAllFloats = async () => {
    const confirmMsg = `¿Estás seguro de restablecer o eliminar el registro de fondo de caja, asistencia y asignación de TODOS los empleados de la lista de hoy?`;
    if (!(await appConfirm(confirmMsg, { title: 'Restablecer Todos los Fondos', confirmLabel: 'Sí, restablecer todo', destructive: true }))) return;

    setActionLoading(true);
    const today = getLocalDateString();

    try {
      // Fetch all attendance for today in a single query
      const { data: allAtt, error: fetchError } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);

      if (fetchError) throw fetchError;

      let countProcessed = 0;

      if (allAtt && allAtt.length > 0) {
        for (const r of allAtt) {
          const hasAttendance = !!(r.check_in || r.break_start || r.break_end || r.check_out);
          if (hasAttendance) {
            console.log(`Preserving attendance during reset all, clearing only cash float for ${r.user_name}`);
            const lastLocObj = parseJsonFields(r.last_location);
            const updatedLocation: any = { ...lastLocObj };
            delete updatedLocation.cash_float;
            delete updatedLocation.cash_closed;
            delete updatedLocation.cash_closed_at;
            delete updatedLocation.cash_sales_total;
            delete updatedLocation.cash_orders_count;
            delete updatedLocation.cash_total_to_deliver;
            delete updatedLocation.closed_by_role;
            delete updatedLocation.closed_by_name;
            if (updatedLocation.driver_session) {
              const ds = { ...updatedLocation.driver_session };
              delete ds.cash_float;
              delete ds.cash_closed;
              delete ds.cash_closed_at;
              delete ds.cash_sales_total;
              delete ds.cash_orders_count;
              delete ds.cash_total_to_deliver;
              delete ds.closed_by_role;
              delete ds.closed_by_name;
              updatedLocation.driver_session = ds;
            }
            if (updatedLocation.operator_session) {
              const os = { ...updatedLocation.operator_session };
              delete os.cash_float;
              delete os.cash_closed;
              delete os.cash_closed_at;
              delete os.cash_sales_total;
              delete os.cash_orders_count;
              delete os.cash_total_to_deliver;
              delete os.closed_by_role;
              delete os.closed_by_name;
              updatedLocation.operator_session = os;
            }

            const { error: updateError } = await supabase
              .from('daily_attendance')
              .update({
                last_location: updatedLocation
              })
              .eq('id', r.id);
            if (updateError) throw updateError;
          } else {
            console.log(`Deleting row during reset all for ${r.user_name} since there is no attendance`);
            const { error: deleteError } = await supabase
              .from('daily_attendance')
              .delete()
              .eq('id', r.id);
            if (deleteError) throw deleteError;
          }
          countProcessed++;
        }
      }

      // Add a single notification reporting the action
      if (countProcessed > 0) {
        await supabase.from('notifications_log').insert([
          {
            title: '🚫 Restablecimiento Completo de Fondos',
            message: `El administrador restableció por completo todos los fondos de caja y registros de asistencia de hoy (${countProcessed} registro(s)).`,
            type: 'finance',
            user_role: 'admin',
            is_read: false
          }
        ]);
      }

      setSelectedEmployees([]);
      await loadData();
      alert('Se han restablecido exitosamente todos los fondos de caja y cierres de hoy.');
    } catch (e: any) {
      alert('Error al restablecer todos los registros: ' + e.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Print shift receipt PDF
  const handleExportReceiptPDF = (driverData: any) => {
    const columns = ['Concepto', 'Detalle'];
    
    const isClosed = !!driverData.is_closed || !!driverData.closed_at;
    const statusLabel = isClosed ? 'Cerrada / Liquidada' : 'Caja Abierta (Sesión Activa)';
    const closeTimeStr = isClosed 
      ? new Date(driverData.closed_at || '').toLocaleString() 
      : 'Borrador (Sesión en Curso)';

    const data = [
      ['Empleado', `${driverData.name}`],
      ['Fondo de Caja (Inicio)', `$${Number(driverData.cash_float || 0).toFixed(2)} pesos`],
      ['Ventas del Día (Efectivo)', `$${Number(driverData.sales_total || 0).toFixed(2)} pesos`],
      ['Cobro de Garrafones Fiados', `$${Number(driverData.recovered_loans_total || 0).toFixed(2)} pesos`],
      ['Ventas por Transferencia Bancaria', `$${Number(driverData.transfer_total || 0).toFixed(2)} pesos (${driverData.transfer_orders_count || 0} pedidos directo a Banco)`],
      ['Total de Entregas Realizadas', `${driverData.orders_count || 0} pedidos`],
      ['Garrafones Fiados Entregados Hoy', `$${Number(driverData.loans_delivered_total || 0).toFixed(2)} pesos (Pendientes, no suma a efectivo)`],
      ['Monto Total Neto en Efectivo a Entregar', `$${Number(driverData.total_to_deliver || 0).toFixed(2)} pesos`],
      ['Estatus de Caja', statusLabel],
      ['Fecha de Cierre / Reporte', closeTimeStr],
      ['Firmado por', `${driverData.name} (Empleado)`],
      ['Recibido por', `${driverData.closed_by_name || 'Administrador (Pendiente)'}`],
    ];

    exportToPDF({
      title: isClosed ? 'Comprobante de Cierre de Caja' : 'Borrador de Corte de Caja',
      subtitle: `QualityWater - Empleado: ${driverData.name} - Fecha: ${todayDate}`,
      columns,
      data,
      filename: `Comprobante_Cierre_${driverData.name.replace(/\s+/g, '_')}`
    });
  };

  // Build the list of driver statuses with floats
  const getDriversStatuses = () => {
    return employees.map(emp => {
      const att = attendances.find(a => namesMatch(a.user_name, emp.name));
      const sales = getDriverSalesObj(emp.name);
      
      const rawLoc = parseJsonFields(att?.last_location);
      const roleSession = emp.role === 'operator' ? rawLoc.operator_session : rawLoc.driver_session;
      const lastLoc = roleSession ? { ...rawLoc, ...roleSession } : rawLoc;
      const floatVal = lastLoc.cash_float !== undefined && lastLoc.cash_float !== null ? Number(lastLoc.cash_float) : null;
      const isClosed = !!lastLoc.cash_closed;
      const closedAt = lastLoc.cash_closed_at || null;
      const closedByName = lastLoc.closed_by_name || null;

      // Closed session values
      const salesTotal = isClosed && lastLoc.cash_sales_total !== undefined 
        ? Number(lastLoc.cash_sales_total) 
        : sales.salesTotal;

      const recoveredLoansTotal = isClosed && lastLoc.cash_recovered_loans !== undefined
        ? Number(lastLoc.cash_recovered_loans)
        : (sales.recoveredLoansTotal || 0);

      const loansDeliveredTotal = isClosed && lastLoc.cash_loans_delivered !== undefined
        ? Number(lastLoc.cash_loans_delivered)
        : (sales.loansTotal || 0);
        
      const ordersCount = isClosed && lastLoc.cash_orders_count !== undefined
        ? Number(lastLoc.cash_orders_count)
        : sales.ordersCount;

      const transferTotal = isClosed && lastLoc.cash_transfer_total !== undefined
        ? Number(lastLoc.cash_transfer_total)
        : (sales.transferTotal || 0);

      const transferOrdersCount = isClosed && lastLoc.cash_transfer_orders_count !== undefined
        ? Number(lastLoc.cash_transfer_orders_count)
        : (sales.transferOrdersCount || 0);

      const trips = getSyncedTrips(rawLoc);
      const activeTripsCount = trips.filter((t: any) => t.status === 'active').length;
      const closedTripsCount = trips.filter((t: any) => t.status === 'closed').length;
      
      const totalLoadedJugs = trips.reduce((acc: number, t: any) => acc + (Number(t.loaded_qty) || 0), 0);
      const totalSoldJugs = trips.reduce((acc: number, t: any) => acc + (Number(t.sold_qty) || 0) + (Number(t.sold_qty_pequeno) || 0), 0);
      const totalBorrowedJugs = trips.reduce((acc: number, t: any) => acc + (Number(t.borrowed_qty) || 0), 0);
      const totalReturnedUnsoldJugs = trips.reduce((acc: number, t: any) => acc + (Number(t.returned_unsold_qty) || 0), 0);
      const totalReturnedEmptyJugs = trips.reduce((acc: number, t: any) => acc + (Number(t.returned_empty_qty) || 0), 0);

      // Active load remaining on vehicle = loaded minus sold and borrowed jugs
      const currentVehicleInventory = trips
        .filter((t: any) => t.status === 'active')
        .reduce((acc: number, t: any) => {
          const loaded = Number(t.loaded_qty) || 0;
          const sold = (Number(t.sold_qty) || 0) + (Number(t.sold_qty_pequeno) || 0);
          const borrowed = Number(t.borrowed_qty) || 0;
          return acc + Math.max(0, loaded - sold - borrowed);
        }, 0);

      const calculatedTotalToDeliver = (floatVal !== null ? floatVal : 0) + salesTotal + recoveredLoansTotal;
      const finalTotalToDeliver = isClosed && lastLoc.cash_total_to_deliver !== undefined
        ? Number(lastLoc.cash_total_to_deliver)
        : calculatedTotalToDeliver;

      return {
        id: emp.id,
        name: emp.name,
        role: emp.role,
        phone: emp.phone,
        hasClockedIn: !!att?.check_in,
        checkInTime: att?.check_in,
        cash_float: floatVal,
        sales_total: salesTotal,
        recovered_loans_total: recoveredLoansTotal,
        loans_delivered_total: loansDeliveredTotal,
        transfer_total: transferTotal,
        transfer_orders_count: transferOrdersCount,
        orders_count: ordersCount,
        is_closed: isClosed,
        closed_at: closedAt,
        closed_by_name: closedByName,
        total_to_deliver: finalTotalToDeliver,
        // Route Trips indicators
        trips,
        active_trips_count: activeTripsCount,
        closed_trips_count: closedTripsCount,
        total_loaded_jugs: totalLoadedJugs,
        total_sold_jugs: totalSoldJugs,
        total_borrowed_jugs: totalBorrowedJugs,
        total_returned_unsold: totalReturnedUnsoldJugs,
        total_returned_empty: totalReturnedEmptyJugs,
        current_vehicle_inventory: currentVehicleInventory
      };
    });
  };

  const driversStatusData = getDriversStatuses();

  // Calculate high-level KPI cards for the admin
  const assignedFloatsTotal = driversStatusData.reduce((acc, d) => acc + (d.cash_float || 0), 0);
  const registeredSalesTotal = driversStatusData.reduce((acc, d) => acc + d.sales_total, 0);
  const collectedTotal = driversStatusData.filter(d => d.is_closed).reduce((acc, d) => acc + d.total_to_deliver, 0);
  const activeInPlayTotal = driversStatusData.filter(d => !d.is_closed).reduce((acc, d) => acc + d.total_to_deliver, 0);

  const isAdmin = currentUser.role === 'admin' || currentUser.role === 'supervisor';
  const isPlantOrAdmin = currentUser.role === 'admin' || currentUser.role === 'operator' || currentUser.role === 'supervisor';

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8">
      {/* Header section */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-2">
        <div>
          <h2 className="text-3xl font-black text-slate-800 italic uppercase">
            Módulo <span className="text-sky-500">Cierre de Caja</span>
          </h2>
          <p className="text-sm font-bold text-slate-400 mt-2 uppercase tracking-widest leading-none">
            {isPlantOrAdmin 
              ? 'Control de capital diario, flotantes y liquidación de personal' 
              : 'Detalle de fondo flotante asignado y balance de liquidación diario'}
          </p>
        </div>
        <button 
          onClick={loadData}
          disabled={loading}
          className="flex items-center gap-2 bg-slate-50 text-slate-500 hover:text-slate-800 border border-slate-100 p-3 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-100 active:scale-95 transition-all self-start md:self-auto"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          Actualizar Datos
        </button>
      </div>

      {/* View Switcher Pill (Interactive toggle only for Admin and Operator roles) */}
      {isPlantOrAdmin && (
        <div className="flex bg-slate-100 p-1.5 rounded-2xl max-w-sm border border-slate-200/50 shadow-inner">
          <button
            onClick={() => setViewMode('admin')}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all ${
              viewMode === 'admin' 
                ? 'bg-white text-slate-800 shadow-md border border-slate-100' 
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Building size={14} />
            Control General
          </button>
          <button
            onClick={() => setViewMode('personal')}
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all ${
              viewMode === 'personal' 
                ? 'bg-white text-slate-800 shadow-md border border-slate-100' 
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <User size={14} />
            Mi Caja Personal
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-[40px] border border-slate-100 p-20 flex flex-col justify-center items-center shadow-sm">
          <Loader2 size={48} className="text-sky-500 animate-spin mb-4" />
          <p className="font-black text-slate-400 uppercase text-xs tracking-widest">Cargando cuentas de caja...</p>
        </div>
      ) : (
        <>
          {/* ROL ADMIN / PLANTA PANEL */}
          {isPlantOrAdmin && viewMode === 'admin' ? (
            <div className="space-y-8">
              {/* Metrics KPIs Dashboard */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm relative overflow-hidden">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Fondos de Caja Asignados</p>
                  <p className="text-2xl font-black text-slate-800 mt-2">${assignedFloatsTotal.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</p>
                  <div className="absolute top-6 right-6 w-10 h-10 bg-sky-50 rounded-2xl flex items-center justify-center text-sky-500">
                    <DollarSign size={20} />
                  </div>
                </div>

                <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm relative overflow-hidden">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Ventas en Ruta Hoy</p>
                  <p className="text-2xl font-black text-slate-800 mt-2">${registeredSalesTotal.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</p>
                  <div className="absolute top-6 right-6 w-10 h-10 bg-emerald-50 rounded-2xl flex items-center justify-center text-emerald-500">
                    <TrendingUp size={20} />
                  </div>
                </div>

                <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm relative overflow-hidden">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Efectivo Recaudado</p>
                  <p className="text-2xl font-black text-emerald-500 mt-2">${collectedTotal.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</p>
                  <div className="absolute top-6 right-6 w-10 h-10 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center">
                    <CheckCircle2 size={20} />
                  </div>
                </div>

                <div className="bg-white p-6 rounded-[32px] border border-slate-100 shadow-sm relative overflow-hidden">
                  <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Pendiente en Ruta</p>
                  <p className="text-2xl font-black text-slate-800 mt-2">${activeInPlayTotal.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</p>
                  <div className="absolute top-6 right-6 w-10 h-10 bg-amber-50 rounded-2xl flex items-center justify-center text-amber-500">
                    <Clock size={20} />
                  </div>
                </div>
              </div>

              {/* FORMULARIO DE ASIGNACIÓN DIRECTA */}
              <div className="bg-white rounded-[40px] border border-slate-100 p-8 shadow-sm space-y-6">
                <div>
                  <h3 className="font-black text-slate-800 uppercase text-sm tracking-tight flex items-center gap-2">
                    <Plus size={18} className="text-sky-500" />
                    Registrar y Asignar <span className="text-sky-500">Fondo de Caja</span>
                  </h3>
                  <p className="text-[10px] font-bold text-slate-400 uppercase mt-0.5">
                    Habilita el fondo de caja diario seleccionando a cualquier empleado, ingresando el monto y enviando el registro
                  </p>
                </div>

                <form onSubmit={handleFormAssignSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6 items-end">
                  {/* Nombre del Empleado Dropdown */}
                  <div className="space-y-2">
                    <label className="text-[9px] font-black uppercase text-slate-400 tracking-widest block ml-1">Empleado</label>
                    <select
                      value={formEmployeeName}
                      onChange={(e) => setFormEmployeeName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-100 p-4 rounded-2xl text-xs font-black text-slate-700 outline-none focus:ring-2 focus:ring-sky-500/20 transition-all cursor-pointer"
                    >
                      <option value="">Selecciona un empleado...</option>
                      {employees.map(e => (
                        <option key={e.id} value={e.name}>
                          {e.name} ({e.role === 'admin' ? 'Admin' : e.role === 'operator' ? 'Planta' : 'Repartidor'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Cantidad en pesos */}
                  <div className="space-y-2">
                    <label className="text-[9px] font-black uppercase text-slate-400 tracking-widest block ml-1">Fondo en Pesos ($)</label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-extrabold text-xs">$</span>
                      <input
                        type="number"
                        min="0"
                        value={formFloatAmount}
                        onChange={(e) => setFormFloatAmount(e.target.value)}
                        placeholder="Ej. 600"
                        className="w-full bg-slate-50 border border-slate-100 pl-8 pr-4 py-4 rounded-2xl text-xs font-black text-slate-800 outline-none focus:ring-2 focus:ring-sky-500/20 transition-all placeholder:font-bold"
                      />
                    </div>
                  </div>

                  {/* Campo fecha */}
                  <div className="space-y-2">
                    <label className="text-[9px] font-black uppercase text-slate-400 tracking-widest block ml-1">Fecha de Registro</label>
                    <input
                      type="date"
                      value={formDate}
                      disabled
                      className="w-full bg-slate-100/60 border border-slate-100/50 p-4 rounded-2xl text-xs font-black text-slate-400 cursor-not-allowed outline-none"
                    />
                  </div>

                  {/* Campo hora */}
                  <div className="space-y-2">
                    <label className="text-[9px] font-black uppercase text-slate-400 tracking-widest block ml-1">Hora de Registro</label>
                    <input
                      type="text"
                      value={formTime}
                      disabled
                      className="w-full bg-slate-100/60 border border-slate-100/50 p-4 rounded-2xl text-xs font-black text-slate-400 cursor-not-allowed outline-none"
                    />
                  </div>

                  {/* Botón de envío */}
                  <div>
                    <button
                      type="submit"
                      disabled={actionLoading}
                      className="w-full bg-sky-500 hover:bg-sky-600 text-white py-4 px-6 rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-lg shadow-sky-500/10 transition-all active:scale-95 flex items-center justify-center gap-2"
                    >
                      {actionLoading ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Unlock size={14} />
                      )}
                      Asignar Fondo
                    </button>
                  </div>
                </form>
              </div>

              {/* Main Table for staff cash registers */}
              <div className="bg-white rounded-[40px] border border-slate-100 shadow-sm overflow-hidden">
                <div className="p-8 border-b border-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-black text-slate-800 uppercase text-[10px] tracking-widest flex items-center gap-2">
                      <ClipboardList size={18} className="text-sky-500" />
                      Estado de Fondos y Cierres de Personal
                    </h3>
                    <p className="text-[9px] font-bold text-slate-400 uppercase mt-1">Asignación diaria de fondos e historial de liquidaciones de hoy</p>
                  </div>
                  {isAdmin && (
                     <div className="flex items-center gap-2">
                      {selectedEmployees.length > 0 && (
                        <button
                          type="button"
                          onClick={handleBulkDeleteFloat}
                          className="flex items-center gap-1.5 px-4 py-2.5 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded-xl font-black text-[9px] uppercase tracking-widest transition-all shadow-sm border border-rose-100"
                        >
                          <Trash2 size={12} />
                          Borrar Seleccionados ({selectedEmployees.length})
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={handleGlobalCashClose}
                          disabled={actionLoading}
                          className="flex items-center gap-1.5 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-black text-[9px] uppercase tracking-widest transition-all shadow-md shadow-amber-500/10"
                          title="Realizar Corte de Caja Global para todos los empleados de hoy"
                        >
                          <Lock size={12} />
                          Corte Global
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={handleExportGlobalPDF}
                          disabled={actionLoading}
                          className="flex items-center gap-1.5 px-4 py-2.5 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-700 rounded-xl font-black text-[9px] uppercase tracking-widest transition-all shadow-sm"
                          title="Exportar Reporte Global de Cortes de Caja de hoy en PDF"
                        >
                          <Printer size={12} />
                          Reporte Global (PDF)
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={handleExportGlobalExcel}
                          disabled={actionLoading}
                          className="flex items-center gap-1.5 px-4 py-2.5 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-700 rounded-xl font-black text-[9px] uppercase tracking-widest transition-all shadow-sm"
                          title="Exportar Reporte Global de Cortes de Caja de hoy en Excel"
                        >
                          <Download size={12} />
                          Reporte Global (Excel)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleResetAllFloats}
                        className="flex items-center gap-1.5 px-4 py-2.5 bg-slate-100 border border-slate-200 hover:bg-slate-200 text-slate-600 rounded-xl font-black text-[9px] uppercase tracking-widest transition-all"
                        title="Restablecer todos los registros de fondos y asistencia de hoy"
                      >
                        <RefreshCw size={12} className={actionLoading ? 'animate-spin' : ''} />
                        Borrar Todo
                      </button>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50/50 text-[10px] font-black uppercase text-slate-400 tracking-widest">
                      <tr>
                        {isAdmin && (
                          <th className="px-6 py-4 text-center w-12">
                            <input
                              type="checkbox"
                              checked={driversStatusData.length > 0 && selectedEmployees.length === driversStatusData.length}
                              onChange={() => {
                                const allChecked = driversStatusData.length > 0 && selectedEmployees.length === driversStatusData.length;
                                if (allChecked) {
                                  setSelectedEmployees([]);
                                } else {
                                  setSelectedEmployees(driversStatusData.map(d => d.name));
                                }
                              }}
                              className="rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer h-4 w-4"
                            />
                          </th>
                        )}
                        <th className="px-8 py-4">Personal</th>
                        <th className="px-8 py-4">Asistencia</th>
                        <th className="px-8 py-4 text-center">Fondo Inicial</th>
                        <th className="px-8 py-4 text-center">Ventas Hoy</th>
                        <th className="px-8 py-4 text-center">Inventario de Ruta</th>
                        <th className="px-8 py-4 text-center">Total a Cobrar</th>
                        <th className="px-8 py-4">Estado Caja</th>
                        <th className="px-8 py-4 text-right">Caja / Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {driversStatusData.length === 0 ? (
                        <tr>
                          <td colSpan={isAdmin ? 8 : 7} className="px-8 py-12 text-center text-xs font-bold text-slate-300 uppercase italic">
                            Sin personal registrado en el sistema.
                          </td>
                        </tr>
                      ) : (
                        driversStatusData.map((drv) => (
                          <tr key={drv.id} className="hover:bg-slate-50 transition-all">
                            {isAdmin && (
                              <td className="px-6 py-5 text-center w-12">
                                <input
                                  type="checkbox"
                                  checked={selectedEmployees.includes(drv.name)}
                                  onChange={() => {
                                    if (selectedEmployees.includes(drv.name)) {
                                      setSelectedEmployees(selectedEmployees.filter(name => name !== drv.name));
                                    } else {
                                      setSelectedEmployees([...selectedEmployees, drv.name]);
                                    }
                                  }}
                                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer h-4 w-4"
                                />
                              </td>
                            )}
                            <td className="px-8 py-5">
                              <p className="font-black text-slate-800 text-sm whitespace-nowrap italic">{drv.name}</p>
                              <div className="flex items-center gap-1.5 mt-1">
                                <span className={`text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider ${
                                  drv.role === 'admin' 
                                    ? 'bg-rose-50 text-rose-500 border border-rose-100' 
                                    : drv.role === 'operator' 
                                      ? 'bg-indigo-50 text-indigo-500 border border-indigo-100'
                                      : 'bg-sky-50 text-sky-500 border border-sky-100'
                                }`}>
                                  {drv.role === 'admin' ? 'Admin' : drv.role === 'operator' ? 'Planta' : 'Repartidor'}
                                </span>
                                <span className="text-[9px] text-slate-400 font-bold uppercase tracking-tighter">{drv.phone || 'Sin número'}</span>
                              </div>
                            </td>
                            <td className="px-8 py-5">
                              {drv.hasClockedIn ? (
                                <div className="flex flex-col">
                                  <span className="text-[9px] font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-100 uppercase inline-block self-start">En Turno</span>
                                  <span className="text-[9px] font-bold text-slate-400 mt-1">
                                    {new Date(drv.checkInTime || '').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[9px] font-black text-slate-300 bg-slate-50 px-2 py-0.5 rounded-lg uppercase inline-block">Sin Marcaje</span>
                              )}
                            </td>
                            <td className="px-8 py-5 text-center">
                              {drv.cash_float !== null ? (
                                <span className="font-black text-sm text-slate-800">$ {drv.cash_float.toFixed(2)}</span>
                              ) : (
                                <span className="text-[10px] font-bold text-rose-400 uppercase italic">No asignado</span>
                              )}
                            </td>
                            <td className="px-8 py-5 text-center">
                              <span className="font-black text-xs text-slate-800">${drv.sales_total.toFixed(2)}</span>
                              <span className="text-[9px] font-bold text-slate-400 block mt-0.5">{drv.orders_count} pedidos</span>
                              {Number(drv.recovered_loans_total || 0) > 0 && (
                                <span className="text-[8.5px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200/60 rounded px-1.5 py-0.5 block mt-1" title="Cobro de garrafones fiados recuperados">
                                  +${Number(drv.recovered_loans_total).toFixed(2)} Cobro Fiados
                                </span>
                              )}
                              {Number(drv.transfer_total || 0) > 0 && (
                                <span className="text-[8.5px] font-black text-indigo-700 bg-indigo-50 border border-indigo-200/60 rounded px-1.5 py-0.5 block mt-1" title="Ventas por transferencia bancaria (Directo a Banco)">
                                  💳 ${Number(drv.transfer_total).toFixed(2)} Trf (Banco)
                                </span>
                              )}
                              {Number(drv.loans_delivered_total || 0) > 0 && (
                                <span className="text-[8px] font-bold text-amber-700 bg-amber-50 rounded px-1 block mt-0.5" title="Garrafones fiados entregados hoy (No suma a corte de efectivo)">
                                  ${Number(drv.loans_delivered_total).toFixed(2)} Fiados s/cobrar
                                </span>
                              )}
                            </td>
                            <td className="px-8 py-5 text-center whitespace-nowrap">
                              {drv.role !== 'client' && drv.role !== 'customer' ? (
                                <div className="flex flex-col items-center space-y-1">
                                  <span className={`font-black text-[10px] px-2 py-1 rounded-xl block ${
                                    drv.current_vehicle_inventory > 0 
                                      ? 'bg-sky-50 text-sky-600 border border-sky-100 font-extrabold' 
                                      : 'bg-slate-50 text-slate-400 font-bold'
                                  }`}>
                                    {drv.current_vehicle_inventory} g. en ruta
                                  </span>
                                  <div className="text-[10px] font-extrabold space-y-0.5 leading-none">
                                    <span className="text-emerald-600 block uppercase tracking-tighter">
                                      🟢 {drv.total_sold_jugs} g. vendidos
                                    </span>
                                    {Number(drv.total_borrowed_jugs || 0) > 0 && (
                                      <span className="text-amber-600 block uppercase tracking-tighter font-black" title="Garrafones entregados en fiado/préstamo en ruta">
                                        🪣 {drv.total_borrowed_jugs} g. fiados
                                      </span>
                                    )}
                                    <span className="text-rose-500 block uppercase tracking-tighter">
                                      🔴 {drv.total_returned_unsold} g. sin vender
                                    </span>
                                  </div>
                                  <span className="text-[7.5px] font-bold text-slate-400 block uppercase tracking-widest leading-none">
                                    ({drv.trips?.length || 0} viajes | {drv.total_loaded_jugs} cargados)
                                  </span>
                                </div>
                              ) : (
                                <span className="text-slate-300 font-bold">-</span>
                              )}
                            </td>
                            <td className="px-8 py-5 text-center">
                              <span className="font-black text-sm text-slate-800">
                                ${drv.total_to_deliver.toFixed(2)}
                              </span>
                              <span className="text-[8px] font-black text-slate-400 block leading-tight mt-0.5 uppercase tracking-widest">
                                {Number(drv.recovered_loans_total || 0) > 0 ? '(Fondo + Ventas + Fiados)' : '(Fondo + Ventas)'}
                              </span>
                            </td>
                            <td className="px-8 py-5">
                              {drv.is_closed ? (
                                <div className="flex flex-col">
                                  <span className="text-[9px] font-black text-white bg-emerald-500 px-2 py-0.5 rounded-lg uppercase inline-block self-start">🟢 LIQUIDADO</span>
                                  <p className="text-[8px] font-bold text-slate-400 mt-1 uppercase leading-none">
                                    Al: {new Date(drv.closed_at || '').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                  </p>
                                </div>
                              ) : drv.cash_float !== null ? (
                                <span className="text-[9px] font-black text-amber-600 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-100 uppercase inline-block">🟡 CAJA ABIERTA</span>
                              ) : (
                                <span className="text-[9px] font-black text-slate-400 bg-slate-100 px-2 py-0.5 rounded-lg uppercase inline-block">SIN INICIAR</span>
                              )}
                            </td>
                            <td className="px-8 py-5 text-right font-semibold">
                              <div className="flex items-center justify-end flex-wrap gap-2">
                                {/* Dispatch additional cargo trip */}
                                {!drv.is_closed && drv.role !== 'client' && drv.role !== 'customer' && (
                                  <button
                                    onClick={() => {
                                      const numStr = prompt(`Registrar salida de Garrafones (Viaje de Carga) para ${drv.name}.\n\n¿Con cuántos garrafones sale el repartidor en este viaje? (Ejem: 20)`, '20');
                                      if (numStr !== null) {
                                        const qty = Number(numStr);
                                        if (isNaN(qty) || qty <= 0) {
                                          alert('Error: Por favor ingresa una cantidad numérica válida mayor a 0.');
                                        } else {
                                          handleAddDriverTrip(drv.name, qty);
                                        }
                                      }
                                    }}
                                    className="px-2.5 py-1.5 bg-emerald-500 hover:bg-emerald-600 border border-emerald-600/10 text-white rounded-xl font-black text-[9px] uppercase tracking-widest transition-all shadow-sm active:scale-95 flex items-center gap-1 shrink-0"
                                    title="Despachar un nuevo viaje de carga con garrafones en ruta"
                                  >
                                    <Plus size={10} /> + Cargar Garrafones
                                  </button>
                                )}

                                {/* Assign or Edit Float */}
                                {!drv.is_closed && (
                                  <button
                                    onClick={() => {
                                      setSelectedDriverForFloat(drv);
                                      setCustomFloatAmount(drv.cash_float !== null ? String(drv.cash_float) : '600');
                                    }}
                                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200/45 rounded-xl font-bold text-[9px] uppercase tracking-widest transition-all whitespace-nowrap shrink-0"
                                  >
                                    {drv.cash_float !== null ? 'Modif. Fondo' : '+ Dar Fondo'}
                                  </button>
                                )}

                                {/* Reset/Delete assigned Float / Closure (Always visible to Admin to allow resetting any entry) */}
                                {isAdmin && (
                                  <button
                                    onClick={() => handleDeleteFloat(drv.name)}
                                    className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                                    title="Eliminar registro de fondo/cierre/asistencia"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                )}

                                {/* Perform close */}
                                {!drv.is_closed ? (
                                  <button
                                    onClick={() => setSelectedDriverForClose(drv)}
                                    className="px-3 py-1.5 bg-sky-500 hover:bg-sky-600 text-white rounded-xl font-black text-[9px] uppercase tracking-widest shadow-md shadow-sky-100 transition-all active:scale-95"
                                  >
                                    Cerrar Caja
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleReopenDriverSession(drv.name)}
                                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-black text-[9px] uppercase tracking-widest shadow-md shadow-amber-100 transition-all active:scale-95 flex items-center gap-1 cursor-pointer"
                                    title="Reabrir la caja/turno para permitir nuevos viajes y registrar nuevas ventas"
                                  >
                                    <Unlock size={10} /> Reabrir Caja
                                  </button>
                                )}

                                {/* Print tickets for closed drawers */}
                                {(drv.cash_float !== null || drv.is_closed) && (
                                  <>
                                    <button
                                      onClick={() => handleExportReceiptPDF(drv)}
                                      className="p-2 bg-slate-50 text-slate-400 hover:text-sky-500 rounded-xl hover:bg-slate-100 transition-all"
                                      title="Comprobante PDF"
                                    >
                                      <Printer size={15} />
                                    </button>
                                    <button
                                      onClick={() => handleExportReceiptExcel(drv)}
                                      className="p-2 bg-slate-50 text-emerald-600 hover:text-emerald-700 rounded-xl hover:bg-slate-100 transition-all"
                                      title="Comprobante Excel"
                                    >
                                      <Download size={15} />
                                    </button>
                                    <button
                                      onClick={() => { if (drv.is_closed) handleReopenCashDrawer(drv.name); }}
                                      className={`p-1.5 text-slate-400 hover:text-amber-500 transition-colors ${drv.is_closed ? "" : "hidden"}`}
                                      title="Reabrir caja"
                                    >
                                      <Unlock size={14} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* DRIVER ROLE PANEL (Vuelo de Repartidor) */
            <div className="space-y-8 max-w-2xl mx-auto">
              {/* Shift status banner */}
              <div className="bg-slate-900 text-white p-8 rounded-[40px] shadow-2xl relative overflow-hidden">
                <div className="relative z-10 space-y-4">
                  <span className="text-[9px] font-black text-sky-400 uppercase tracking-[0.2em] block">
                    {currentUser.role === 'operator' ? 'SISTEMA DE LIQUIDACIÓN DE PLANTA' : 'SISTEMA DE LIQUIDACIÓN DE RUTA'}
                  </span>
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-white/10 text-white rounded-2xl flex items-center justify-center font-black">
                      <User size={24} />
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase leading-none">
                        {currentUser.role === 'operator' ? 'Operador de Planta activo' : 'Repartidor activo'}
                      </p>
                      <p className="text-lg font-black italic text-white uppercase mt-1">{effectiveEmployeeName}</p>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-white/10 flex justify-between items-center text-xs">
                    <div>
                      <p className="text-[9px] font-black text-slate-400 uppercase">Estatus actual de tu caja</p>
                      <div className="flex items-center gap-2 mt-1">
                        {activeDriverSession ? (
                          <>
                            {activeDriverSession.last_location?.cash_closed ? (
                              <span className="text-[10px] font-black text-emerald-400 uppercase">🟢 CERRADO Y ENTREGADO</span>
                            ) : activeDriverSession.last_location?.cash_float !== undefined ? (
                              <span className="text-[10px] font-black text-amber-400 uppercase">🟡 EN CURSO (ABIERTA)</span>
                            ) : (
                              <span className="text-[10px] font-black text-yellow-500 uppercase">⚠️ ESPERANDO ASIGNACIÓN DE FONDO</span>
                            )}
                          </>
                        ) : (
                          <span className="text-[10px] font-black text-rose-400 uppercase">🔴 SIN REGISTRO DE ENTRADA HOY</span>
                        )}
                      </div>
                    </div>
                    
                    {/* Timestamp if closed */}
                    {activeDriverSession?.last_location?.cash_closed && (
                      <div className="text-right">
                        <p className="text-[9px] font-black text-slate-400 uppercase">Cerrado el</p>
                        <p className="font-bold text-white mt-0.5">{new Date(activeDriverSession.last_location?.cash_closed_at).toLocaleTimeString()}</p>
                      </div>
                    )}
                  </div>
                </div>
                <div className="absolute -top-12 -right-12 w-48 h-48 bg-sky-500/10 rounded-full blur-3xl" />
              </div>

              {/* Main workflow box */}
              {activeDriverSession?.last_location?.cash_closed ? (
                /* Closed Ticket Mockup */
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-xl text-center space-y-6"
                >
                  <div className="w-16 h-16 bg-emerald-100 text-emerald-500 rounded-full flex items-center justify-center mx-auto shadow-sm">
                    <CheckCircle2 size={36} />
                  </div>
                  <div>
                    <h3 className="text-2xl font-black text-slate-800 uppercase italic">¡Caja Liquidada!</h3>
                    <p className="text-xs text-slate-400 uppercase tracking-widest font-bold mt-1">Has realizado tu cierre de caja de hoy con éxito.</p>
                  </div>

                  {/* Receipt overview details */}
                  <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100 text-left space-y-4 max-w-sm mx-auto font-mono text-xs">
                    <div className="border-b border-dashed border-slate-200 pb-3 text-center">
                      <p className="font-extrabold text-[10px] tracking-widest text-slate-400 uppercase">QUALITYWATER PURIFICADORA</p>
                      <p className="text-[10px] text-slate-500 font-bold mt-1">Ticket #: CLOS-{activeDriverSession.id.substring(0, 6).toUpperCase()}</p>
                    </div>

                    <div className="flex justify-between">
                      <span className="text-slate-400 uppercase">Fondo Recibido:</span>
                      <span className="font-black text-slate-800">${Number(activeDriverSession.last_location?.cash_float || 0).toFixed(2)}</span>
                    </div>

                    <div className="flex justify-between">
                      <span className="text-slate-400 uppercase">Ventas Entregadas:</span>
                      <span className="font-black text-slate-800">${Number(activeDriverSession.last_location?.cash_sales_total || 0).toFixed(2)}</span>
                    </div>

                    <div className="border-t border-dashed border-slate-200 pt-3 flex justify-between font-extrabold text-sm">
                      <span className="text-slate-500 uppercase">TOTAL ENTREGADO:</span>
                      <span className="text-slate-800">${Number(activeDriverSession.last_location?.cash_total_to_deliver || 0).toFixed(2)}</span>
                    </div>
                  </div>

                  <div className="flex gap-4 justify-center flex-wrap">
                    <button
                      onClick={() => {
                        const completeClosureData = {
                          name: effectiveEmployeeName,
                          cash_float: Number(activeDriverSession.last_location?.cash_float || 0),
                          sales_total: Number(activeDriverSession.last_location?.cash_sales_total || 0),
                          orders_count: getDriverSalesObj(effectiveEmployeeName).ordersCount,
                          total_to_deliver: Number(activeDriverSession.last_location?.cash_total_to_deliver || 0),
                          closed_at: activeDriverSession.last_location?.cash_closed_at,
                          closed_by_name: activeDriverSession.last_location?.closed_by_name
                        };
                        handleExportReceiptPDF(completeClosureData);
                      }}
                      className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-6 py-3.5 rounded-[20px] font-black text-xs uppercase tracking-widest shadow-xl transition-all active:scale-95"
                    >
                      <Download size={16} /> Descargar PDF
                    </button>
                    <button
                      onClick={() => {
                        const completeClosureData = {
                          name: effectiveEmployeeName,
                          cash_float: Number(activeDriverSession.last_location?.cash_float || 0),
                          sales_total: Number(activeDriverSession.last_location?.cash_sales_total || 0),
                          orders_count: getDriverSalesObj(effectiveEmployeeName).ordersCount,
                          total_to_deliver: Number(activeDriverSession.last_location?.cash_total_to_deliver || 0),
                          closed_at: activeDriverSession.last_location?.cash_closed_at,
                          closed_by_name: activeDriverSession.last_location?.closed_by_name
                        };
                        handleExportReceiptExcel(completeClosureData);
                      }}
                      className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3.5 rounded-[20px] font-black text-xs uppercase tracking-widest shadow-xl transition-all active:scale-95"
                    >
                      <Download size={16} /> Descargar Excel
                    </button>
                  </div>
                </motion.div>
              ) : true ? (
                /* Driver Drawer active - can perform Cierre */
                <div className="space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
                      <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none">Fondo de Caja (Inicio)</p>
                      <p className="text-2xl font-black text-slate-800 mt-2">
                        ${Number(activeDriverSession?.last_location?.cash_float || 0).toFixed(2)}
                      </p>
                      <span className="text-[8px] text-slate-400 block mt-1 uppercase">
                        {activeDriverSession?.last_location?.cash_float !== undefined ? 'Entregado por el Admin' : 'Fondo Base ($0.00)'}
                      </span>
                    </div>

                    <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
                      <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-none">Tus Ventas de Hoy</p>
                      <p className="text-2xl font-black text-slate-800 mt-2">
                        ${Number(getDriverSalesObj(effectiveEmployeeName).salesTotal).toFixed(2)}
                      </p>
                      <span className="text-[8px] text-slate-400 block mt-1 uppercase">
                        {getDriverSalesObj(effectiveEmployeeName).ordersCount} pedidos confirmados
                      </span>
                    </div>
                  </div>

                  {/* CONTROL DE INVENTARIO Y VIAJES EN RUTA */}
                  <div className="bg-white p-8 rounded-[40px] border border-slate-100 shadow-md space-y-6">
                    <div className="flex justify-between items-center">
                      <div>
                        <h4 className="text-sm font-black text-slate-800 uppercase italic">🚚 Control de Inventario y Viajes</h4>
                        <p className="text-[10px] font-bold text-slate-400 mt-1 uppercase tracking-tight">Registro de salida y retorno de garrafones para corte cuadratura</p>
                      </div>
                      <span className="text-xs font-mono font-black py-1 px-3 bg-slate-100 text-slate-600 rounded-xl">
                        {(activeDriverSession?.last_location?.trips || []).length} Viajes
                      </span>
                    </div>

                    {/* Quick Stats of Jugs */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                      <div className="p-3 bg-slate-50 border border-slate-100/60 rounded-2xl">
                        <span className="text-[8px] font-black text-slate-400 block uppercase">Total Cargados</span>
                        <span className="text-base font-black text-slate-700 block mt-1">
                          {(activeDriverSession?.last_location?.trips || []).reduce((acc: number, t: any) => acc + (Number(t.loaded_qty) || 0), 0)}
                        </span>
                      </div>
                      <div className="p-3 bg-emerald-50/50 border border-emerald-100/30 rounded-2xl">
                        <span className="text-[8px] font-black text-emerald-600 block uppercase">Total Vendidos</span>
                        <span className="text-base font-black text-emerald-600 block mt-1">
                          {(activeDriverSession?.last_location?.trips || []).reduce((acc: number, t: any) => acc + (Number(t.sold_qty) || 0), 0)}
                        </span>
                      </div>
                      <div className="p-3 bg-sky-50/60 border border-sky-100/35 rounded-2xl">
                        <span className="text-[8px] font-black text-sky-600 block uppercase">Por Vender (Ruta)</span>
                        <span className="text-base font-black text-sky-600 block mt-1">
                          {(activeDriverSession?.last_location?.trips || [])
                            .filter((t: any) => t.status === 'active')
                            .reduce((acc: number, t: any) => acc + Math.max(0, (Number(t.loaded_qty) || 0) - (Number(t.sold_qty) || 0)), 0)}
                        </span>
                      </div>
                      <div className="p-3 bg-rose-50/60 border border-rose-100/35 rounded-2xl">
                        <span className="text-[8px] font-black text-rose-600 block uppercase">Sin Vender (Devueltos)</span>
                        <span className="text-base font-black text-rose-600 block mt-1">
                          {(activeDriverSession?.last_location?.trips || []).reduce((acc: number, t: any) => acc + (Number(t.returned_unsold_qty) || 0), 0)}
                        </span>
                      </div>
                    </div>

                    {/* NEW TRIP BUTTON / DISPATCH (ONLY FOR ADMIN OR OPERATOR, NEVER FOR DRIVER) */}
                    {currentUser.role !== 'driver' ? (
                      <div className="pt-2">
                        <button
                          onClick={() => {
                            const numStr = prompt('Registrar Salida de Planta (Nuevo Viaje)\n\n¿Con cuántos garrafones llenos sales de planta en este viaje?', '20');
                            if (numStr !== null) {
                              const qty = Number(numStr);
                              if (isNaN(qty) || qty <= 0) {
                                alert('Error: Por favor ingresa un número válido mayor a 0');
                              } else {
                                handleAddDriverTrip(effectiveEmployeeName, qty);
                              }
                            }
                          }}
                          className="w-full flex items-center justify-center gap-2 bg-emerald-50 hover:bg-emerald-100/85 text-emerald-600 border border-emerald-200 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all active:scale-95 shadow-sm"
                        >
                          <Plus size={14} /> Registrar Salida de Planta (Nuevo Viaje)
                        </button>
                      </div>
                    ) : (
                      <div className="p-3 bg-slate-50 border border-slate-100 rounded-2xl text-center">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                          ℹ️ La carga y asignación de viajes de garrafones es gestionada exclusivamente por Planta o Administración.
                        </p>
                      </div>
                    )}

                    {/* TRIPS LIST */}
                    <div className="space-y-3">
                      <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Lista de Viajes de Hoy</p>
                      {(activeDriverSession?.last_location?.trips || []).length === 0 ? (
                        <p className="text-[10px] text-slate-400 uppercase italic font-bold text-center py-4 bg-slate-50 rounded-2xl">No has registrado ningún viaje hoy.</p>
                      ) : (
                        <div className="space-y-2 max-h-60 overflow-y-auto">
                          {(activeDriverSession?.last_location?.trips || []).map((t: any) => (
                            <div key={t.id} className="p-4 bg-slate-50 border border-slate-100 rounded-2xl space-y-3">
                              <div className="flex justify-between items-center text-xs">
                                <span className="font-extrabold text-slate-600 uppercase">Viaje #{t.trip_number}</span>
                                <span className={`text-[8px] font-black px-2 py-0.5 rounded uppercase tracking-wider ${
                                  t.status === 'active' 
                                    ? 'bg-amber-100 text-amber-700 animate-pulse' 
                                    : 'bg-slate-200 text-slate-600'
                                }`}>
                                  {t.status === 'active' ? 'En ruta (Activo)' : 'Retornado / Liquidado'}
                                </span>
                              </div>

                              <div className="grid grid-cols-4 gap-2 text-center text-[10px] font-mono">
                                <div className="bg-white p-1.5 rounded-lg">
                                  <span className="text-[7px] text-slate-400 uppercase font-sans">Cargado</span>
                                  <span className="block font-black text-slate-800">{t.loaded_qty}</span>
                                </div>
                                <div className="bg-white p-1.5 rounded-lg border border-rose-100">
                                  <span className="text-[7px] text-rose-500 uppercase font-sans font-black">Sin Vender</span>
                                  <span className="block font-black text-rose-600">{t.status === 'active' ? '-' : t.returned_unsold_qty}</span>
                                </div>
                                <div className="bg-white p-1.5 rounded-lg">
                                  <span className="text-[7px] text-slate-400 uppercase font-sans font-medium">Dev. Vacíos</span>
                                  <span className="block font-black text-slate-800">{t.status === 'active' ? '-' : t.returned_empty_qty}</span>
                                </div>
                                <div className="bg-white p-1.5 rounded-lg">
                                  <span className="text-[7px] text-slate-400 uppercase font-sans font-medium">Vendidos</span>
                                  <span className="block font-black text-emerald-600 font-bold">{t.status === 'active' ? '-' : t.sold_qty}</span>
                                </div>
                              </div>

                              {((t.loaded_qty_rosa || t.loaded_qty_azul || t.loaded_qty_color || t.loaded_qty_pequeno || t.loaded_qty_lavar)) ? (
                                <div className="p-2 bg-sky-50/50 border border-sky-100 rounded-xl space-y-1 text-left">
                                  <p className="text-[7.5px] font-black text-slate-405 uppercase tracking-widest leading-none">Carga Desglosada:</p>
                                  <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[8.5px] font-extrabold text-slate-650">
                                    {t.loaded_qty_rosa > 0 && <span className="flex items-center gap-0.5">🌸 Rosas: <strong className="text-slate-800">{t.loaded_qty_rosa}</strong></span>}
                                    {t.loaded_qty_azul > 0 && <span className="flex items-center gap-0.5">🔷 Azules: <strong className="text-slate-800">{t.loaded_qty_azul}</strong></span>}
                                    {t.loaded_qty_color > 0 && <span className="flex items-center gap-0.5">🌈 Color: <strong className="text-slate-800">{t.loaded_qty_color}</strong></span>}
                                    {t.loaded_qty_pequeno > 0 && <span className="flex items-center gap-0.5">🍼 Pequeños: <strong className="text-slate-800">{t.loaded_qty_pequeno}</strong></span>}
                                    {t.loaded_qty_lavar > 0 && <span className="flex items-center gap-0.5">🧼 A Lavar: <strong className="text-slate-800">{t.loaded_qty_lavar}</strong></span>}
                                  </div>
                                </div>
                              ) : null}

                              {t.assigned_route && (
                                <div className="p-2 bg-indigo-50 border border-indigo-100 rounded-xl flex items-center justify-between text-left">
                                  <span className="text-[8px] font-black text-indigo-700 uppercase tracking-widest leading-none">Ruta Asignada:</span>
                                  <strong className="text-[10px] font-black text-indigo-900 uppercase italic">{t.assigned_route}</strong>
                                </div>
                              )}

                              {/* ACTIVE TRIP LIQUIDATION FORM */}
                              {t.status === 'active' ? (
                                <div className="p-3 bg-white border border-slate-200/60 rounded-xl space-y-3">
                                  <p className="text-[8px] font-black text-slate-500 uppercase tracking-wider">📦 Registrar Retorno de Viaje (Regreso a Planta)</p>
                                  <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                      <label className="text-[7px] font-black uppercase text-slate-400 block">Llenos Regresados (No vendidos)</label>
                                      <input 
                                        type="number"
                                        min="0"
                                        max={t.loaded_qty}
                                        defaultValue={0}
                                        id={`unsold-${t.id}`}
                                        className="w-full bg-slate-50 border border-slate-200 p-2 rounded-lg text-xs font-black text-slate-800 outline-none"
                                      />
                                    </div>
                                    <div className="space-y-1">
                                      <label className="text-[7px] font-black uppercase text-slate-400 block">Envases Vacíos devueltos</label>
                                      <input 
                                        type="number"
                                        min="0"
                                        defaultValue={t.loaded_qty}
                                        id={`empty-${t.id}`}
                                        className="w-full bg-slate-50 border border-slate-200 p-2 rounded-lg text-xs font-black text-slate-800 outline-none"
                                      />
                                    </div>

                                    {true && (
                                      <>
                                        <div className="space-y-1 col-span-2 border-t border-slate-100 pt-2 mt-1">
                                          <p className="text-[7.5px] font-black text-slate-400 uppercase tracking-widest">Liquidación Pequeños:</p>
                                        </div>
                                        <div className="space-y-1">
                                          <label className="text-[7px] font-black uppercase text-slate-400 block">Pequeños Llenos Regresados</label>
                                          <input 
                                            type="number"
                                            min="0"
                                            max={t.loaded_qty_pequeno || 0}
                                            defaultValue={0}
                                            id={`unsold-peq-${t.id}`}
                                            className="w-full bg-slate-50 border border-slate-200 p-2 rounded-lg text-xs font-black text-slate-800 outline-none"
                                          />
                                        </div>
                                        <div className="space-y-1">
                                          <label className="text-[7px] font-black uppercase text-slate-400 block">Pequeños Vacíos Devueltos</label>
                                          <input 
                                            type="number"
                                            min="0"
                                            defaultValue={t.loaded_qty_pequeno || 0}
                                            id={`empty-peq-${t.id}`}
                                            className="w-full bg-slate-50 border border-slate-200 p-2 rounded-lg text-xs font-black text-slate-800 outline-none"
                                          />
                                        </div>
                                      </>
                                    )}
                                  </div>
                                  <button
                                    onClick={() => {
                                      const unsoldInp = document.getElementById(`unsold-${t.id}`) as HTMLInputElement;
                                      const emptyInp = document.getElementById(`empty-${t.id}`) as HTMLInputElement;
                                      const unsold = Number(unsoldInp?.value || 0);
                                      const empties = Number(emptyInp?.value || 0);
                                      if (unsold < 0 || unsold > t.loaded_qty) {
                                        alert(`Error: Los garrafones devueltos llenos deben ser entre 0 y ${t.loaded_qty}`);
                                        return;
                                      }
                                      if (empties < 0) {
                                        alert('Error: Los envases vacíos no pueden ser negativos.');
                                        return;
                                      }

                                      let unsoldPeq = 0;
                                      let emptyPeq = 0;
                                      if (true) {
                                        const unsoldPeqInp = document.getElementById(`unsold-peq-${t.id}`) as HTMLInputElement;
                                        const emptyPeqInp = document.getElementById(`empty-peq-${t.id}`) as HTMLInputElement;
                                        unsoldPeq = Number(unsoldPeqInp?.value || 0);
                                        emptyPeq = Number(emptyPeqInp?.value || 0);

                                        if (unsoldPeq < 0 || unsoldPeq > (t.loaded_qty_pequeno || 0)) {
                                          alert(`Error: Los garrafones pequeños devueltos llenos deben ser entre 0 y ${t.loaded_qty_pequeno || 0}`);
                                          return;
                                        }
                                        if (emptyPeq < 0) {
                                          alert('Error: Los envases vacíos pequeños no pueden ser negativos.');
                                          return;
                                        }
                                      }

                                      handleReconcileDriverTrip(effectiveEmployeeName, t.id, unsold, empties, unsoldPeq, emptyPeq);
                                    }}
                                    className="w-full bg-sky-500 hover:bg-sky-600 text-white text-[9px] font-black uppercase py-2.5 rounded-xl transition-all shadow-sm active:scale-95"
                                  >
                                    Liquidación Retorno (Fin de Viaje)
                                  </button>
                                </div>
                              ) : (
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    onClick={() => handleDeleteDriverTrip(effectiveEmployeeName, t.id)}
                                    className="text-[8px] font-black uppercase tracking-wider text-rose-500 hover:text-rose-700 bg-rose-50/50 hover:bg-rose-50 px-2 py-1 rounded transition-colors"
                                  >
                                    Eliminar Registro
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Math Formula visual presentation */}
                  <div className="bg-sky-50/50 p-8 rounded-[36px] border border-sky-100/50 space-y-6">
                    <h4 className="text-[10px] font-black text-sky-600 uppercase tracking-widest mb-1">Cálculo de Fórmula de Cierre de Caja</h4>
                    
                    <div className="space-y-3 font-bold text-sm text-slate-600">
                      <div className="flex justify-between">
                        <span>Fondo de Caja inicial:</span>
                        <span className="text-slate-800">${Number(activeDriverSession?.last_location?.cash_float || 0).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>+ Ventas cobradas hoy (Efectivo):</span>
                        <span className="text-slate-800">${Number(getDriverSalesObj(effectiveEmployeeName).salesTotal).toFixed(2)}</span>
                      </div>
                      {Number(getDriverSalesObj(effectiveEmployeeName).recoveredLoansTotal || 0) > 0 && (
                        <div className="flex justify-between text-amber-600">
                          <span>+ Cobros Garrafones Fiados:</span>
                          <span>${Number(getDriverSalesObj(effectiveEmployeeName).recoveredLoansTotal || 0).toFixed(2)}</span>
                        </div>
                      )}
                      {Number(getDriverSalesObj(effectiveEmployeeName).transferTotal || 0) > 0 && (
                        <div className="flex justify-between text-indigo-600 text-xs">
                          <span>💳 Transferencias a Banco (No suma a efectivo):</span>
                          <span>${Number(getDriverSalesObj(effectiveEmployeeName).transferTotal || 0).toFixed(2)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-base font-black pt-2 text-slate-800 border-t border-sky-100">
                        <span className="uppercase">EFECTIVO FÍSICO A ENTREGAR:</span>
                        <span className="text-sky-600 font-extrabold text-xl">
                          ${(
                            Number(activeDriverSession?.last_location?.cash_float || 0) + 
                            Number(getDriverSalesObj(effectiveEmployeeName).salesTotal) +
                            Number(getDriverSalesObj(effectiveEmployeeName).recoveredLoansTotal || 0)
                          ).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Cierre Action Button */}
                  <button
                    onClick={() => {
                      const salesObj = getDriverSalesObj(effectiveEmployeeName);
                      const dummyDrv = {
                        name: effectiveEmployeeName,
                        cash_float: Number(activeDriverSession?.last_location?.cash_float || 0),
                        sales_total: Number(salesObj.salesTotal),
                        orders_count: Number(salesObj.ordersCount),
                        recovered_loans_total: Number(salesObj.recoveredLoansTotal || 0),
                        loans_delivered_total: Number(salesObj.loansTotal || 0),
                        transfer_total: Number(salesObj.transferTotal || 0),
                        transfer_orders_count: Number(salesObj.transferOrdersCount || 0)
                      };
                      setSelectedDriverForClose(dummyDrv);
                    }}
                    className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white py-5 rounded-[24px] font-black text-xs uppercase tracking-widest shadow-xl shadow-slate-950/10 active:scale-95 transition-all cursor-pointer"
                  >
                    <Lock size={16} /> Realizar Cierre de Caja de Hoy
                  </button>
                </div>
              ) : (
                /* Waiting for cash float assignment */
                <div className="bg-white p-12 rounded-[40px] border border-slate-100 shadow-xl text-center space-y-6">
                  <div className="w-16 h-16 bg-amber-50 text-amber-500 rounded-full flex items-center justify-center mx-auto">
                    <Clock size={32} className="animate-pulse" />
                  </div>
                  <div>
                    <h3 className="text-xl font-black text-slate-800 uppercase italic">Esperando Asignación de Fondo</h3>
                    <p className="text-xs text-slate-400 font-bold max-w-sm mx-auto uppercase mt-2 leading-relaxed">
                      Para poder iniciar tu jornada y registrar tus ventas, el administrador o encargado debe asignarte un fondo de caja de inicio (ej. $600 pesos).
                    </p>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-2xl text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                    {currentUser.role === 'operator' ? (
                      <span>⚠️ Por favor solicita tu fondo al encargado antes de iniciar operaciones en la planta.</span>
                    ) : (
                      <span>⚠️ Por favor solicita tu fondo al encargado antes de salir a ruta.</span>
                    )}
                  </div>
                  {currentUser.role === 'operator' && (
                    <button
                      onClick={() => {
                        const val = prompt('Iniciar Caja de Planta\n\n¿Quieres iniciar tu caja de planta ahora mismo? Ingresa el fondo de caja inicial o deja en 0:', '0');
                        if (val !== null) {
                          const amount = Number(val) || 0;
                          handleAssignFloat(currentUser.name, amount);
                        }
                      }}
                      className="mt-4 inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white font-black text-[10px] uppercase tracking-widest px-6 py-3 rounded-2xl shadow-md transition-all active:scale-95"
                    >
                      <Plus size={14} /> Iniciar mi propia Caja con $0 o Fondo
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* MODAL: ASSIGN INITIAL FLOAT (FOR ADMIN/OPERATORS) */}
      <AnimatePresence>
        {selectedDriverForFloat && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !actionLoading && setSelectedDriverForFloat(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-[40px] shadow-2xl overflow-hidden p-8 z-[121]"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-lg font-black text-slate-800 uppercase italic">Asignar <span className="text-sky-500">Fondo de Caja</span></h3>
                <button 
                  type="button"
                  onClick={() => setSelectedDriverForFloat(null)}
                  disabled={actionLoading}
                  className="p-2 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  <X size={20} className="text-slate-400" />
                </button>
              </div>

              <div className="space-y-6">
                <div className="bg-slate-50 p-4 rounded-2xl flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-500 text-white flex items-center justify-center font-black">
                    {selectedDriverForFloat.name.charAt(0)}
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 font-black uppercase">Fondo para el repartidor</p>
                    <p className="text-sm font-black text-slate-800 uppercase italic">{selectedDriverForFloat.name}</p>
                  </div>
                </div>

                {/* Preset quick values selector */}
                <div className="space-y-2">
                  <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1">Valores Rápidos de Asignación</label>
                  <div className="grid grid-cols-4 gap-2">
                    {['200', '400', '600', '1000'].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setCustomFloatAmount(val)}
                        className={`p-3 rounded-2xl font-black text-xs transition-all border ${
                          customFloatAmount === val 
                            ? 'bg-sky-50 border-sky-500 text-sky-600' 
                            : 'bg-white border-slate-100 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        ${val}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom numeric field */}
                <div className="space-y-1.5">
                  <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1">O Ingresa un Monto Personalizado ($)</label>
                  <input 
                    type="number"
                    value={customFloatAmount}
                    onChange={(e) => setCustomFloatAmount(e.target.value)}
                    placeholder="Ej. 600"
                    className="w-full bg-slate-50 border border-slate-100 p-4 rounded-2xl text-base font-black text-slate-800 placeholder:font-bold outline-none focus:ring-2 focus:ring-sky-500/20 transition-all"
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <button 
                    type="button"
                    disabled={actionLoading}
                    onClick={() => setSelectedDriverForFloat(null)}
                    className="flex-1 py-4 bg-slate-100 text-slate-500 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-200 transition-all text-center"
                  >
                    Cancelar
                  </button>
                  <button 
                    type="button"
                    disabled={actionLoading || !customFloatAmount || isNaN(Number(customFloatAmount))}
                    onClick={() => handleAssignFloat(selectedDriverForFloat.name, Number(customFloatAmount))}
                    className="flex-2 bg-sky-500 text-white py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-xl shadow-sky-500/10 hover:bg-sky-600 transition-all active:scale-95 flex items-center justify-center gap-2"
                  >
                    {actionLoading ? <Loader2 size={14} className="animate-spin" /> : <Unlock size={14} />}
                    Asignar $ {customFloatAmount}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: SHIFT CLOSING CONFIRMATION */}
      <AnimatePresence>
        {selectedDriverForClose && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !actionLoading && setSelectedDriverForClose(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-[40px] shadow-2xl overflow-hidden p-8 z-[121]"
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-lg font-black text-slate-800 uppercase italic">Confirmar <span className="text-sky-500">Cierre de Caja</span></h3>
                <button 
                  type="button"
                  onClick={() => setSelectedDriverForClose(null)}
                  disabled={actionLoading}
                  className="p-2 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  <X size={20} className="text-slate-400" />
                </button>
              </div>

              <div className="space-y-6">
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wide leading-relaxed">
                  ¿Confirmas que {currentUser.role === 'operator' ? 'el personal de planta' : 'el repartidor'} ha concluido su turno y deseas realizar el cierre contable con los siguientes datos?
                </p>

                {/* Closing details list */}
                <div className="bg-slate-50 p-5 rounded-3xl border border-slate-100 space-y-3.5 text-xs">
                  <div className="flex justify-between">
                    <span className="font-bold text-slate-400 uppercase">{currentUser.role === 'operator' ? 'Operador/Planta:' : 'Repartidor:'}</span>
                    <span className="font-black text-slate-800 italic uppercase">{selectedDriverForClose.name}</span>
                  </div>

                  <div className="flex justify-between">
                    <span className="font-bold text-slate-400 uppercase">Fondo Inicial:</span>
                    <span className="font-black text-slate-800">${Number(selectedDriverForClose.cash_float).toFixed(2)} pesos</span>
                  </div>

                  <div className="flex justify-between">
                    <span className="font-bold text-slate-400 uppercase">Ventas Diarias (Efectivo Hoy):</span>
                    <span className="font-black text-slate-800">${Number(selectedDriverForClose.sales_total || 0).toFixed(2)} pesos</span>
                  </div>

                  {Number(selectedDriverForClose.recovered_loans_total || 0) > 0 && (
                    <div className="flex justify-between bg-emerald-50 p-3 rounded-2xl border border-emerald-200/60">
                      <div>
                        <span className="font-black text-emerald-800 uppercase text-[10px] block">Cobro de Garrafones Fiados:</span>
                        <span className="text-[9px] text-emerald-600 font-bold">Cartera de fiados recuperada en ruta</span>
                      </div>
                      <span className="font-black text-emerald-700 text-xs">+${Number(selectedDriverForClose.recovered_loans_total).toFixed(2)} pesos</span>
                    </div>
                  )}

                  {Number(selectedDriverForClose.transfer_total || 0) > 0 && (
                    <div className="flex justify-between bg-indigo-50 p-3 rounded-2xl border border-indigo-200/60">
                      <div>
                        <span className="font-black text-indigo-900 uppercase text-[10px] block">Ventas por Transferencia Bancaria:</span>
                        <span className="text-[9px] text-indigo-600 font-bold">{selectedDriverForClose.transfer_orders_count || 1} pagos directo a Banco (NO suma a efectivo físico)</span>
                      </div>
                      <span className="font-black text-indigo-800 text-xs">${Number(selectedDriverForClose.transfer_total).toFixed(2)} pesos</span>
                    </div>
                  )}

                  {Number(selectedDriverForClose.loans_delivered_total || 0) > 0 && (
                    <div className="flex justify-between bg-amber-50 p-3 rounded-2xl border border-amber-200/60">
                      <div>
                        <span className="font-black text-amber-800 uppercase text-[10px] block">Fiados Entregados Hoy (Pendientes):</span>
                        <span className="text-[9px] text-amber-600 font-bold">Pendientes de cobro (NO suma a corte de efectivo)</span>
                      </div>
                      <span className="font-black text-amber-700 text-xs">${Number(selectedDriverForClose.loans_delivered_total).toFixed(2)} pesos</span>
                    </div>
                  )}

                  {/* Gastos de Ruta / Viáticos */}
                  <div className="bg-rose-50/70 p-3 rounded-2xl border border-rose-200/60 space-y-2">
                    <div className="flex justify-between items-center">
                      <div>
                        <span className="font-black text-rose-800 uppercase text-[10px] block">Gastos de Ruta / Gasolina (Opcional):</span>
                        <span className="text-[9px] text-rose-600 font-bold">Resta del efectivo entregado</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-black text-rose-600">-$</span>
                        <input
                          type="number"
                          min="0"
                          value={routeExpenses === 0 ? '' : routeExpenses}
                          onChange={e => setRouteExpenses(Math.max(0, Number(e.target.value) || 0))}
                          placeholder="0.00"
                          className="w-24 bg-white border border-rose-300 rounded-xl px-2.5 py-1 text-right text-xs font-black text-rose-700 outline-none"
                        />
                      </div>
                    </div>
                    {routeExpenses > 0 && (
                      <input
                        type="text"
                        value={routeExpensesNotes}
                        onChange={e => setRouteExpensesNotes(e.target.value)}
                        placeholder="Concepto del gasto (Ejem: Gasolina camioneta $150)"
                        className="w-full bg-white border border-rose-200 rounded-lg p-2 text-[10px] font-bold text-slate-700 outline-none"
                      />
                    )}
                  </div>

                  <div className="border-t border-dashed border-slate-200 pt-3.5 flex justify-between text-slate-800 font-extrabold">
                    <span className="font-bold text-slate-500 uppercase text-[10px] tracking-widest">EFECTIVO TOTAL ENTREGADO:</span>
                    <span className="text-sm font-black text-sky-600">
                      ${Math.max(0, (
                        Number(selectedDriverForClose.cash_float) + 
                        Number(selectedDriverForClose.sales_total || 0) + 
                        Number(selectedDriverForClose.recovered_loans_total || 0) - 
                        Number(routeExpenses || 0)
                      )).toFixed(2)} pesos
                    </span>
                  </div>
                </div>

                <div className="flex gap-3 pt-2">
                  <button 
                    type="button"
                    disabled={actionLoading}
                    onClick={() => {
                      setSelectedDriverForClose(null);
                      setRouteExpenses(0);
                      setRouteExpensesNotes('');
                    }}
                    className="flex-1 py-4 bg-slate-100 text-slate-500 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-200 transition-all text-center"
                  >
                    Volver
                  </button>
                  <button 
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleCloseCashDrawer(
                      selectedDriverForClose.name, 
                      Number(selectedDriverForClose.cash_float), 
                      Number(selectedDriverForClose.sales_total), 
                      Number(selectedDriverForClose.orders_count),
                      Number(selectedDriverForClose.recovered_loans_total || 0),
                      Number(selectedDriverForClose.loans_delivered_total || 0),
                      Number(selectedDriverForClose.transfer_total || 0),
                      Number(selectedDriverForClose.transfer_orders_count || 0),
                      Number(routeExpenses || 0),
                      routeExpensesNotes
                    )}
                    className="flex-2 bg-slate-900 text-white py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-xl shadow-slate-950/10 hover:bg-slate-800 transition-all active:scale-95 flex items-center justify-center gap-2"
                  >
                    {actionLoading ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />}
                    Confirmar y Liquidar
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: ASSIGN SUCCESS POPUP (FOR ADMIN/OPERATORS) */}
      <AnimatePresence>
        {assignedSuccessModal && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setAssignedSuccessModal(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-sm bg-white rounded-[40px] shadow-2xl overflow-hidden p-8 z-[131] text-center"
            >
              <div className="flex justify-end absolute top-4 right-4">
                <button 
                  type="button"
                  onClick={() => setAssignedSuccessModal(null)}
                  className="p-2 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  <X size={20} className="text-slate-400" />
                </button>
              </div>

              <div className="flex flex-col items-center mt-4">
                <div className="w-16 h-16 rounded-full bg-emerald-500/10 border-4 border-emerald-500/20 text-emerald-500 flex items-center justify-center mb-6">
                  <CheckCircle2 size={36} />
                </div>
                
                <h3 className="text-xl font-black text-slate-800 uppercase italic mb-2">¡Asignación <span className="text-emerald-500">Exitosa</span>!</h3>
                <p className="text-xs text-slate-400 font-bold uppercase tracking-wide mb-6">
                  Fondo de caja registrado correctamente
                </p>

                <div className="w-full bg-slate-50 p-6 rounded-3xl border border-slate-100 space-y-4 mb-6">
                  <div className="flex flex-col items-center">
                    <span className="text-[10px] text-slate-400 font-black uppercase mb-1">Empleado</span>
                    <span className="text-sm font-black text-slate-800 uppercase italic leading-none">{assignedSuccessModal.employeeName}</span>
                  </div>
                  <div className="border-t border-dashed border-slate-200" />
                  <div className="flex flex-col items-center">
                    <span className="text-[10px] text-slate-400 font-black uppercase mb-1">Monto Asignado</span>
                    <span className="text-2xl font-black text-emerald-600">${assignedSuccessModal.amount.toFixed(2)} pesos</span>
                  </div>
                </div>

                <button 
                  type="button"
                  onClick={() => setAssignedSuccessModal(null)}
                  className="w-full py-4 bg-slate-950 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all active:scale-95 shadow-xl shadow-slate-900/10"
                >
                  Entendido
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
