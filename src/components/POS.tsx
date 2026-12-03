import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ShoppingBag, 
  Plus, 
  Minus, 
  Trash2, 
  User, 
  Phone, 
  CreditCard, 
  DollarSign, 
  Share2, 
  Printer, 
  Check, 
  Loader2, 
  X, 
  Search,
  CheckCircle2,
  AlertCircle,
  Gift,
  Truck,
  PackageCheck
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { normalizeEmployeeName, namesMatch, getLocalDateString } from '../utils/nameHelper';
import { openExternalLink } from '../utils/appDialogs';
import { getOrderRoute } from '../utils/routeHelper';
import { acquireOfflineSyncLock, releaseOfflineSyncLock } from '../utils/tripSyncHelper';

interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
}

interface Customer {
  id: string;
  name: string;
  address: string;
  phone: string;
}

interface CartItem {
  product: Product;
  quantity: number;
  giftQuantity?: number;
}

interface POSProps {
  userRole: string | null;
  userName?: string | null;
}

export default function POS({ userRole, userName: propUserName }: POSProps) {
  // Active logged-in user session
  const [userName, setUserName] = useState<string>('');
  
  // Driver Active Attendance & Trip States
  const [activeAttendance, setActiveAttendance] = useState<any | null>(null);
  const [loadingAttendance, setLoadingAttendance] = useState(false);

  const parseJsonFields = (val: any) => {
    if (!val) return {};
    if (typeof val === 'string') {
      try { return JSON.parse(val); } catch (_) { return {}; }
    }
    return val;
  };

  const fetchActiveAttendance = async (currentUserName: string) => {
    if (!currentUserName || userRole !== 'driver') return;
    setLoadingAttendance(true);
    
    try {
      const backupStr = localStorage.getItem('local_active_attendance_backup');
      if (backupStr) {
        const parsedBackup = JSON.parse(backupStr);
        if (namesMatch(parsedBackup.user_name, currentUserName)) {
          setActiveAttendance(parsedBackup);
        }
      }
    } catch (_) {}

    if (!navigator.onLine) {
      setLoadingAttendance(false);
      return;
    }

    try {
      const today = getLocalDateString();
      const { data, error } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);
      
      if (error) {
        console.error('Error fetching attendance:', error);
        return;
      }

      if (data) {
        const found = data.find(a => namesMatch(a.user_name, currentUserName));
        if (found) {
          setActiveAttendance(found);
          localStorage.setItem('local_active_attendance_backup', JSON.stringify(found));
        } else {
          setActiveAttendance(null);
          localStorage.removeItem('local_active_attendance_backup');
        }
      }
    } catch (e) {
      console.error('Error in fetchActiveAttendance:', e);
    } finally {
      setLoadingAttendance(false);
    }
  };

  const handleInitializeTrip = async (loadedQty: number) => {
    if (!userName) {
      alert('Error: No se ha detectado el nombre del repartidor en la sesión.');
      return;
    }
    setLoading(true);
    try {
      const today = getLocalDateString();
      const { data: todayAtt } = await supabase
        .from('daily_attendance')
        .select('*')
        .eq('work_date', today);

      let existing = (todayAtt || []).find(a => namesMatch(a.user_name, userName));
      
      if (!existing) {
        let { data: newAtt, error: createError } = await supabase
          .from('daily_attendance')
          .insert([{
            user_name: userName,
            user_role: 'driver',
            work_date: today,
            check_in: new Date().toISOString(),
            last_location: {
              trips: []
            }
          }])
          .select()
          .single();

        if (createError && (createError.code === '42703' || createError.code === 'PGRST204' || createError.message?.toLowerCase().includes('column'))) {
          const retryRes = await supabase
            .from('daily_attendance')
            .insert([{
              user_name: userName,
              work_date: today,
              check_in: new Date().toISOString(),
              last_location: {
                trips: []
              }
            }])
            .select()
            .single();
          newAtt = retryRes.data;
          createError = retryRes.error;
        }

        if (createError) {
          console.error('Error creating attendance:', createError);
          alert('Error al iniciar jornada. Intenta de nuevo.');
          return;
        }
        existing = newAtt;
      }

      const existingLocation = parseJsonFields(existing?.last_location);
      const trips = (Array.isArray(existingLocation.trips) && existingLocation.trips.length > 0)
        ? existingLocation.trips
        : (Array.isArray(existingLocation.driver_session?.trips) ? existingLocation.driver_session.trips : []);
      const newTrip = {
        id: 'T-' + Math.floor(10000 + Math.random() * 90000),
        trip_number: trips.length + 1,
        loaded_qty: Number(loadedQty) || 0,
        loaded_qty_rosa: 0,
        loaded_qty_azul: Number(loadedQty) || 0,
        loaded_qty_color: 0,
        loaded_qty_pequeno: 0,
        loaded_qty_lavar: 0,
        returned_unsold_qty: 0,
        returned_empty_qty: 0,
        sold_qty: 0,
        sold_qty_pequeno: 0,
        borrowed_qty: 0,
        status: 'active',
        loaded_at: new Date().toISOString()
      };

      const nextTrips = [...trips, newTrip];
      const updatedLocation: any = {
        ...existingLocation,
        trips: nextTrips
      };
      if (existingLocation.driver_session) {
        updatedLocation.driver_session = {
          ...existingLocation.driver_session,
          trips: nextTrips
        };
      }

      const { error: updateError } = await supabase
        .from('daily_attendance')
        .update({ last_location: updatedLocation })
        .eq('id', existing.id);

      if (updateError) {
        console.error('Error updating trips:', updateError);
        alert('Error al registrar viaje.');
      } else {
        const updatedAtt = {
          ...existing,
          last_location: updatedLocation
        };
        setActiveAttendance(updatedAtt);
        localStorage.setItem('local_active_attendance_backup', JSON.stringify(updatedAtt));
        setNotification({
          type: 'success',
          message: `🚚 ¡Viaje #${newTrip.trip_number} iniciado con ${loadedQty} garrafones!`
        });
      }
    } catch (e) {
      console.error('Error in handleInitializeTrip:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleCloseActiveTrip = async () => {
    if (!activeAttendance) return;
    setLoading(true);
    try {
      const lastLoc = parseJsonFields(activeAttendance.last_location);
      const trips = (Array.isArray(lastLoc.trips) && lastLoc.trips.length > 0)
        ? lastLoc.trips
        : (Array.isArray(lastLoc.driver_session?.trips) ? lastLoc.driver_session.trips : []);
      const activeTripIndex = trips.findIndex((t: any) => t.status === 'active');
      
      if (activeTripIndex === -1) {
        alert('No se encontró ningún viaje activo para liquidar.');
        return;
      }
      
      const activeTrip = trips[activeTripIndex];
      const loadedPequeno = Number(activeTrip.loaded_qty_pequeno || 0);
      const loadedLarge = Math.max(0, Number(activeTrip.loaded_qty || 0) - loadedPequeno);
      const borrowedPequeno = Number(activeTrip.borrowed_qty_pequeno || 0);
      const borrowedRegular = activeTrip.borrowed_qty_regular !== undefined
        ? Number(activeTrip.borrowed_qty_regular || 0)
        : Math.max(0, Number(activeTrip.borrowed_qty || 0) - borrowedPequeno);
      const sold = Math.max(0, loadedLarge - Number(closeTripUnsold) - borrowedRegular);
      const soldPequeno = Math.max(0, loadedPequeno - Number(closeTripUnsoldPequeno) - borrowedPequeno);
      
      const updatedTrip = {
        ...activeTrip,
        returned_unsold_qty: Number(closeTripUnsold),
        returned_empty_qty: Number(closeTripEmpty),
        sold_qty: sold,
        returned_unsold_pequeno: Number(closeTripUnsoldPequeno),
        returned_empty_pequeno: Number(closeTripEmptyPequeno),
        sold_qty_pequeno: soldPequeno,
        status: 'closed',
        closed_at: new Date().toISOString()
      };
      
      const updatedTrips = [...trips];
      updatedTrips[activeTripIndex] = updatedTrip;
      
      const updatedLocation: any = {
        ...lastLoc,
        trips: updatedTrips
      };
      if (lastLoc.driver_session) {
        updatedLocation.driver_session = {
          ...lastLoc.driver_session,
          trips: updatedTrips
        };
      }
      
      const { error: updateError } = await supabase
        .from('daily_attendance')
        .update({ last_location: updatedLocation })
        .eq('id', activeAttendance.id);
        
      if (updateError) throw updateError;
      
      const updatedAtt = {
        ...activeAttendance,
        last_location: updatedLocation
      };
      
      setActiveAttendance(updatedAtt);
      localStorage.setItem('local_active_attendance_backup', JSON.stringify(updatedAtt));
      setShowCloseTripModal(false);
      
      // Send notification alert to operator/admin
      await supabase.from('notifications_log').insert([{
        title: '🚚 Viaje Liquidado por Repartidor',
        message: `El repartidor ${userName} liquidó su viaje #${activeTrip.trip_number}. Vendió: ${sold} g. grandes y ${soldPequeno} g. pequeños. Regresó: ${closeTripUnsold} grandes llenos y ${closeTripEmpty} vacíos.`,
        type: 'delivery',
        user_role: 'admin',
        is_read: false
      }]);
      
      setNotification({
        type: 'success',
        message: `✅ ¡Viaje #${activeTrip.trip_number} liquidado y cerrado con éxito!`
      });
    } catch (e: any) {
      console.error('Error closing trip:', e);
      alert('Error al liquidar y cerrar el viaje: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  // Helper to check if a product is a small garrafon
  const isSmallGarrafon = (name: string): boolean => {
    const n = name.toLowerCase();
    return (n.includes('garrafón') || n.includes('garrafon')) && 
           (n.includes('pequeño') || n.includes('pequeno') || n.includes('chico') || n.includes('10l') || n.includes('10 l'));
  };

  // Helper to check if a product is a regular garrafon
  const isRegularGarrafon = (name: string): boolean => {
    const n = name.toLowerCase();
    return (n.includes('garrafón') || n.includes('garrafon')) && !isSmallGarrafon(name);
  };

  const parseJugsFromItemsString = (itemsStr: string) => {
    let regular = 0;
    let small = 0;
    if (!itemsStr) return { regular, small };

    const parts = itemsStr.split(',');
    parts.forEach(part => {
      const pLower = part.toLowerCase();
      const qtyMatch = part.match(/(\d+)\s*x?/i);
      const qty = qtyMatch ? parseInt(qtyMatch[1], 10) : 1;

      if (pLower.includes('pequeño') || pLower.includes('pequeno') || pLower.includes('chico') || pLower.includes('10l')) {
        small += qty;
      } else if (pLower.includes('garrafón') || pLower.includes('garrafon') || pLower.includes('azul') || pLower.includes('rosa') || pLower.includes('color') || pLower.includes('envase')) {
        regular += qty;
      }
    });

    return { regular, small };
  };

  const updateDriverAttendanceJugs = async (
    overrideDriverName?: string, 
    overrideRegularSold?: number, 
    overrideSmallSold?: number,
    isBorrowedDelivery: boolean = false
  ) => {
    let totalRegularGarrafonesSold = overrideRegularSold ?? 0;
    let totalSmallGarrafonesSold = overrideSmallSold ?? 0;

    if (overrideRegularSold === undefined && overrideSmallSold === undefined) {
      cart.forEach(item => {
        if (isSmallGarrafon(item.product.name)) {
          totalSmallGarrafonesSold += item.quantity;
        } else if (isRegularGarrafon(item.product.name)) {
          totalRegularGarrafonesSold += item.quantity;
        }
      });
    }

    if (totalRegularGarrafonesSold <= 0 && totalSmallGarrafonesSold <= 0) return;

    const targetDriverName = overrideDriverName || userName || '';
    if (!targetDriverName) return;

    try {
      let targetAtt = activeAttendance;

      if (!targetAtt || !namesMatch(targetAtt.user_name, targetDriverName)) {
        try {
          const backupStr = localStorage.getItem('local_active_attendance_backup');
          if (backupStr) {
            const parsedBackup = JSON.parse(backupStr);
            if (namesMatch(parsedBackup.user_name, targetDriverName)) {
              targetAtt = parsedBackup;
            }
          }
        } catch (_) {}

        if (navigator.onLine) {
          const today = getLocalDateString();
          const { data: dbAtt } = await supabase
            .from('daily_attendance')
            .select('*')
            .eq('work_date', today);

          const found = (dbAtt || []).find(a => namesMatch(a.user_name, targetDriverName));
          if (found) {
            targetAtt = found;
          }
        }
      }

      const todayStr = getLocalDateString();
      const lastLoc = targetAtt ? parseJsonFields(targetAtt.last_location) : {};
      const sourceTrips = (Array.isArray(lastLoc.trips) && lastLoc.trips.length > 0)
        ? lastLoc.trips
        : (Array.isArray(lastLoc.driver_session?.trips) ? lastLoc.driver_session.trips : []);
      const trips = sourceTrips.map((t: any) => ({ ...t }));
      
      let activeTrip = trips.find((t: any) => t.status === 'active');

      if (activeTrip) {
        if (isBorrowedDelivery) {
          activeTrip.borrowed_qty = (Number(activeTrip.borrowed_qty) || 0) + totalRegularGarrafonesSold + totalSmallGarrafonesSold;
          activeTrip.borrowed_qty_regular = (Number(activeTrip.borrowed_qty_regular) || 0) + totalRegularGarrafonesSold;
          activeTrip.borrowed_qty_pequeno = (Number(activeTrip.borrowed_qty_pequeno) || 0) + totalSmallGarrafonesSold;
        } else {
          activeTrip.sold_qty = (Number(activeTrip.sold_qty) || 0) + totalRegularGarrafonesSold;
          activeTrip.sold_qty_pequeno = (Number(activeTrip.sold_qty_pequeno) || 0) + totalSmallGarrafonesSold;
        }
      } else {
        activeTrip = {
          id: 'T-' + Math.floor(10000 + Math.random() * 90000),
          trip_number: trips.length + 1,
          loaded_qty: totalRegularGarrafonesSold + totalSmallGarrafonesSold,
          loaded_qty_rosa: 0,
          loaded_qty_azul: totalRegularGarrafonesSold,
          loaded_qty_color: 0,
          loaded_qty_pequeno: totalSmallGarrafonesSold,
          loaded_qty_lavar: 0,
          returned_unsold_qty: 0,
          returned_empty_qty: 0,
          sold_qty: isBorrowedDelivery ? 0 : totalRegularGarrafonesSold,
          sold_qty_pequeno: isBorrowedDelivery ? 0 : totalSmallGarrafonesSold,
          borrowed_qty: isBorrowedDelivery ? (totalRegularGarrafonesSold + totalSmallGarrafonesSold) : 0,
          borrowed_qty_regular: isBorrowedDelivery ? totalRegularGarrafonesSold : 0,
          borrowed_qty_pequeno: isBorrowedDelivery ? totalSmallGarrafonesSold : 0,
          status: 'active',
          loaded_at: new Date().toISOString()
        };
        trips.push(activeTrip);
      }

      const updatedLocation: any = {
        ...lastLoc,
        trips: trips
      };
      if (lastLoc.driver_session) {
        updatedLocation.driver_session = {
          ...lastLoc.driver_session,
          trips: trips
        };
      }

      const updatedAtt = {
        ...(targetAtt || {
          user_name: targetDriverName,
          user_role: 'driver',
          work_date: todayStr,
          check_in: new Date().toISOString()
        }),
        last_location: updatedLocation
      };

      if (!overrideDriverName || namesMatch(targetDriverName, userName)) {
        setActiveAttendance(updatedAtt);
      }
      localStorage.setItem('local_active_attendance_backup', JSON.stringify(updatedAtt));

      if (navigator.onLine) {
        if (targetAtt?.id) {
          await supabase
            .from('daily_attendance')
            .update({ last_location: updatedLocation })
            .eq('id', targetAtt.id);
        } else {
          await supabase
            .from('daily_attendance')
            .upsert({
              user_name: targetDriverName,
              user_role: 'driver',
              work_date: todayStr,
              check_in: new Date().toISOString(),
              last_location: updatedLocation
            }, { onConflict: 'user_name, work_date' });
        }
      }
    } catch (e) {
      console.error('Error updating driver attendance jugs:', e);
    }
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem('qw_session');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.user_name) {
          const normName = normalizeEmployeeName(parsed.user_name);
          setUserName(normName);
          fetchActiveAttendance(normName);
        }
      } else {
        const backupStr = localStorage.getItem('quality_water_session_backup');
        if (backupStr) {
          const parsedBackup = JSON.parse(backupStr);
          if (parsedBackup.userName) {
            const normName = normalizeEmployeeName(parsedBackup.userName);
            setUserName(normName);
            fetchActiveAttendance(normName);
          }
        }
      }
    } catch (e) {
      console.warn('Error reading session inside POS:', e);
    }
  }, []);

  useEffect(() => {
    if (propUserName) {
      const normName = normalizeEmployeeName(propUserName);
      setUserName(normName);
      fetchActiveAttendance(normName);
    }
  }, [propUserName]);

  // Auto-detect assignedRoute for driver or active trip
  useEffect(() => {
    if (userRole === 'driver') {
      let detectedRoute = '';
      if (activeAttendance) {
        const trips = Array.isArray(activeAttendance.trips) ? activeAttendance.trips : [];
        const activeTrip = trips.find((t: any) => t.status === 'in_progress' || !t.closed_at);
        if (activeTrip?.assigned_route) {
          detectedRoute = getOrderRoute({ assigned_route: activeTrip.assigned_route });
        } else if (trips[trips.length - 1]?.assigned_route) {
          detectedRoute = getOrderRoute({ assigned_route: trips[trips.length - 1].assigned_route });
        }
      }
      if (!detectedRoute && userName) {
        const driverRoute = getOrderRoute({ assigned_to_name: userName });
        if (driverRoute && driverRoute !== '4.- Planta o Local') {
          detectedRoute = driverRoute;
        }
      }
      if (detectedRoute && detectedRoute !== '4.- Planta o Local') {
        setAssignedRoute(detectedRoute);
      }
    }
  }, [userRole, userName, activeAttendance]);

  // Products & Customers from DB
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  
  // Search and Select States
  const [productSearch, setProductSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  
  // Selected Customer or Free Text Customer
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [manualCustomerName, setManualCustomerName] = useState('Venta Mostrador');
  const [manualCustomerPhone, setManualCustomerPhone] = useState('');
  const [manualCustomerAddress, setManualCustomerAddress] = useState('Mostrador');

  // Transaction States
  const [offlineSalesCount, setOfflineSalesCount] = useState<number>(() => {
    try {
      const pendingStr = localStorage.getItem('pending_offline_sales');
      if (pendingStr) {
        const parsed = JSON.parse(pendingStr);
        return Array.isArray(parsed) ? parsed.length : 0;
      }
    } catch (_) {}
    return 0;
  });
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'transfer' | 'gift' | 'debt' | 'borrowed'>('cash');
  const [saleChannel, setSaleChannel] = useState<'mostrador' | 'whatsapp'>('mostrador');
  const [assignedRoute, setAssignedRoute] = useState<string>('4.- Planta o Local');
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error', message: string } | null>(null);
  
  // Generated Ticket Modal
  const [showTicketModal, setShowTicketModal] = useState(false);
  const [generatedTicket, setGeneratedTicket] = useState<{
    id: string;
    customer_name: string;
    items: { name: string; quantity: number; price: number; giftQuantity?: number }[];
    total: number;
    payment_method: string;
    date: string;
    phone?: string;
  } | null>(null);

  // Pedidos a Recoger (Wash & Return) States
  const [isPickupOrder, setIsPickupOrder] = useState(false);
  const [pickupJugsCount, setPickupJugsCount] = useState<number>(1);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [assignedDriverId, setAssignedDriverId] = useState('');
  const [assignedDriverName, setAssignedDriverName] = useState('');

  // Soportes de Adeudos / Ventas con saldo pendiente
  const [posIsDebt, setPosIsDebt] = useState(false);
  const [posAmountPaidToday, setPosAmountPaidToday] = useState(0);

  // States for customer debt tracking & inline settlement in POS
  const [customerPendingDebts, setCustomerPendingDebts] = useState<any[]>([]);
  const [showPOSDebtModal, setShowPOSDebtModal] = useState(false);
  const [posDebtPaymentAmount, setPosDebtPaymentAmount] = useState<number>(0);
  const [posDebtPaymentMethod, setPosDebtPaymentMethod] = useState<'cash' | 'transfer' | 'card'>('cash');
  const [isProcessingPOSDebt, setIsProcessingPOSDebt] = useState(false);

  // States for driver-side active trip closure (Liquidación por Ruta)
  const [showCloseTripModal, setShowCloseTripModal] = useState(false);
  const [closeTripUnsold, setCloseTripUnsold] = useState(0);
  const [closeTripEmpty, setCloseTripEmpty] = useState(0);
  const [closeTripUnsoldPequeno, setCloseTripUnsoldPequeno] = useState(0);
  const [closeTripEmptyPequeno, setCloseTripEmptyPequeno] = useState(0);

  const fetchCustomerDebts = async (customerName: string) => {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('status', 'pending_payment');
      
      if (!error && data) {
        const filtered = data.filter(o => o.customer_name && namesMatch(o.customer_name, customerName));
        setCustomerPendingDebts(filtered);
      }
    } catch (err) {
      console.warn('Error fetching customer debts:', err);
    }
  };

  useEffect(() => {
    if (selectedCustomer) {
      fetchCustomerDebts(selectedCustomer.name);
    } else {
      setCustomerPendingDebts([]);
    }
  }, [selectedCustomer]);

  const handleApplyPOSDebtPayment = async () => {
    if (!selectedCustomer) return;
    if (posDebtPaymentAmount <= 0) {
      alert('Por favor introduce un monto de pago válido.');
      return;
    }

    setIsProcessingPOSDebt(true);
    try {
      const nowIso = new Date().toISOString();
      const todayIso = getLocalDateString();
      const todayMx = new Date().toLocaleDateString('es-MX');
      const collectorName = userName || (userRole === 'driver' ? 'Repartidor' : 'Mostrador');
      const pmValue = posDebtPaymentMethod === 'transfer' ? 'transfer' : posDebtPaymentMethod === 'card' ? 'card' : 'cash';
      const methodTag = pmValue === 'transfer'
        ? '[MÉTODO DE PAGO: TRANSFERENCIA] [payment_method: transfer]'
        : pmValue === 'card'
          ? '[MÉTODO DE PAGO: TARJETA]'
          : '(EFECTIVO)';
      const auditTag = `[COBRADO POR: ${collectorName}] [FECHA COBRO: ${todayMx}] [${todayIso}] ${methodTag}`;

      const safeUpdateDebtOrder = async (orderId: string, fullPayload: Record<string, any>) => {
        let { error } = await supabase
          .from('orders')
          .update(fullPayload)
          .eq('id', orderId);

        if (error && (error.code === '42703' || error.code === 'PGRST204' || error.message?.toLowerCase().includes('column'))) {
          const minimalPayload: Record<string, any> = {
            status: fullPayload.status,
            items: fullPayload.items
          };
          if (fullPayload.total_price !== undefined) {
            minimalPayload.total_price = fullPayload.total_price;
          }
          const retry = await supabase
            .from('orders')
            .update(minimalPayload)
            .eq('id', orderId);
          error = retry.error;
        }
        return error;
      };

      const totalPaidNow = Number(posDebtPaymentAmount);
      let remainingPayment = totalPaidNow;
      // Ordenar adeudos del más antiguo al más nuevo
      const sortedDebts = [...customerPendingDebts].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );

      for (const order of sortedDebts) {
        if (remainingPayment <= 0) break;

        const orderTotal = Number(order.total_price || 0);

        if (remainingPayment >= orderTotal) {
          // Liquidar este pedido por completo
          const updateErr = await safeUpdateDebtOrder(order.id, {
            status: 'delivered',
            items: `${order.items} [ADEUDO LIQUIDADO POR ${collectorName.toUpperCase()}] ${auditTag}`,
            payment_method: pmValue,
            borrowed_paid: true,
            borrowed_status: 'paid',
            borrowed_paid_at: nowIso,
            ...(pmValue === 'transfer' ? { transfer_validated: false } : {})
          });

          if (updateErr) throw updateErr;
          remainingPayment -= orderTotal;
        } else {
          // Pago parcial de este pedido de adeudo
          const updateErr = await safeUpdateDebtOrder(order.id, {
            status: 'delivered',
            total_price: remainingPayment,
            items: `${order.items} [ADEUDO PARCIALMENTE RECAUDADO POR ${collectorName.toUpperCase()}] ${auditTag}`,
            payment_method: pmValue,
            borrowed_paid: true,
            borrowed_status: 'paid',
            borrowed_paid_at: nowIso,
            ...(pmValue === 'transfer' ? { transfer_validated: false } : {})
          });

          if (updateErr) throw updateErr;

          const remainder = Math.max(0, orderTotal - remainingPayment);
          const { error: insertErr } = await safeInsertOrder({
            customer_name: order.customer_name,
            address: order.address,
            items: `${order.items} [SALDO RESTANTE DEL ADEUDO]`,
            total_price: remainder,
            status: 'pending_payment',
            source: order.source || 'pos',
            payment_method: 'cash',
            assigned_to: order.assigned_to,
            assigned_to_name: order.assigned_to_name || collectorName,
            created_at: order.created_at || nowIso
          });

          if (insertErr) throw insertErr;

          remainingPayment = 0;
        }
      }

      // Notificar al administrador/planta del cobro recuperado
      try {
        await supabase.from('notifications_log').insert([{
          title: '💵 Adeudo Cobrado en POS',
          message: `${collectorName} cobró $${totalPaidNow.toFixed(2)} (${pmValue === 'transfer' ? 'Transferencia' : pmValue === 'card' ? 'Tarjeta' : 'Efectivo'}) de adeudo al cliente ${selectedCustomer.name}.`,
          type: 'order',
          user_role: 'admin',
          is_read: false
        }]);
      } catch (notifErr) {
        console.warn('No se pudo registrar notificación de cobro POS:', notifErr);
      }

      setNotification({
        type: 'success',
        message: `✅ Pago de adeudo por $${totalPaidNow.toFixed(2)} registrado y sincronizado con Caja.`
      });
      await fetchCustomerDebts(selectedCustomer.name);
      setShowPOSDebtModal(false);
    } catch (err: any) {
      console.error('Error applying debt payment in POS:', err);
      alert('Error al aplicar el pago del adeudo: ' + err.message);
    } finally {
      setIsProcessingPOSDebt(false);
    }
  };

  // Self-healing database insert helper to safely handle missing table schema columns and UUID mismatches
  const safeInsertOrder = async (payload: any): Promise<{ data: any; error: any }> => {
    let cleanedPayload = { ...payload };

    // Helper: Is a string a valid UUID v4 / UUID format?
    const isUUID = (str: any) => typeof str === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);

    // Pre-clean: If assigned_to is a text name instead of UUID, move it to assigned_to_name
    if (cleanedPayload.assigned_to && !isUUID(cleanedPayload.assigned_to)) {
      if (!cleanedPayload.assigned_to_name) {
        cleanedPayload.assigned_to_name = cleanedPayload.assigned_to;
      }
      cleanedPayload.assigned_to = null;
    }

    let attempts = 0;
    
    while (attempts < 10) {
      try {
        const { data, error } = await supabase.from('orders').insert([cleanedPayload]).select();
        
        if (!error) {
          return { data, error: null };
        }
        
        const errMsg = error.message || '';
        const errCode = error.code || '';
        
        // Handle duplicate insertions gracefully
        const isDuplicate = errCode === '23505' || 
                            errMsg.toLowerCase().includes('duplicate') ||
                            errMsg.toLowerCase().includes('already exists');
                            
        if (isDuplicate) {
          return { data: null, error: null };
        }
        
        let modified = false;

        // Self-heal 1: Handle UUID format errors (22P02 or invalid input syntax for type uuid)
        if (errCode === '22P02' || errMsg.toLowerCase().includes('uuid') || errMsg.toLowerCase().includes('22p02')) {
          if (cleanedPayload.assigned_to && !isUUID(cleanedPayload.assigned_to)) {
            cleanedPayload.assigned_to_name = cleanedPayload.assigned_to_name || cleanedPayload.assigned_to;
            cleanedPayload.assigned_to = null;
            modified = true;
          } else if (cleanedPayload.assigned_to) {
            delete cleanedPayload.assigned_to;
            modified = true;
          }
        }

        // Self-heal 2: Dynamic extraction of missing columns (PostgREST PGRST204 / 42703)
        const colMatches = [
          ...errMsg.matchAll(/column ["']?([a-zA-Z0-9_]+)["']? of relation/gi),
          ...errMsg.matchAll(/Could not find the ['"]?([a-zA-Z0-9_]+)['"]? column/gi),
          ...errMsg.matchAll(/['"]([a-zA-Z0-9_]+)['"] in the schema cache/gi),
          ...errMsg.matchAll(/column ['"]?([a-zA-Z0-9_]+)['"]? does not exist/gi)
        ];

        for (const match of colMatches) {
          const colName = match[1];
          if (colName && colName in cleanedPayload) {
            const val = cleanedPayload[colName];
            delete cleanedPayload[colName];
            if (val !== null && val !== undefined && val !== '') {
              cleanedPayload.items = `${cleanedPayload.items || ''} [${colName}: ${val}]`;
            }
            modified = true;
          }
        }

        // Self-heal 3: Specific fallbacks for known optional columns
        const optionalCols = [
          'assigned_route', 
          'assigned_to_name', 
          'assigned_to',
          'is_borrowed', 
          'borrowed_jugs_count', 
          'whatsapp_number', 
          'payment_method', 
          'metadata'
        ];

        for (const col of optionalCols) {
          if (col in cleanedPayload && errMsg.toLowerCase().includes(col.toLowerCase())) {
            const val = cleanedPayload[col];
            delete cleanedPayload[col];
            if (val !== null && val !== undefined && val !== '') {
              cleanedPayload.items = `${cleanedPayload.items || ''} [${col}: ${val}]`;
            }
            modified = true;
          }
        }

        if (!modified) {
          return { data: null, error };
        }
      } catch (err) {
        return { data: null, error: err };
      }
      
      attempts++;
    }
    
    return { data: null, error: { message: 'Max self-healing attempts reached' } };
  };

  // Background Auto Sychronization for Offline Sales
  const syncOfflineSales = async () => {
    if (!acquireOfflineSyncLock()) return;
    try {
      const pendingStr = localStorage.getItem('pending_offline_sales');
      if (!pendingStr) return;
      const pendingList = JSON.parse(pendingStr);
      if (!Array.isArray(pendingList) || pendingList.length === 0) return;

      console.log(`📶 Intentando sincronizar ${pendingList.length} ventas locales pendientes con Supabase...`);
      
      const successfulIndexes: number[] = [];
      
      for (let i = 0; i < pendingList.length; i++) {
        const rawPayload = pendingList[i];
        const { _tripSynced, ...cleanOrderPayload } = rawPayload || {};
        try {
          const { error } = await safeInsertOrder(cleanOrderPayload);
          const isDuplicate = error && (
            error.code === '23505' || 
            error.message?.toLowerCase().includes('duplicate') ||
            error.message?.toLowerCase().includes('already exists')
          );
          if (!error || isDuplicate) {
            successfulIndexes.push(i);

            // Solo actualizar garrafones del viaje si no se descontaron ya al guardar offline
            if (!_tripSynced && !isDuplicate) {
              const { regular, small } = parseJugsFromItemsString(cleanOrderPayload.items || '');
              const driverName = cleanOrderPayload.assigned_to_name || cleanOrderPayload.assigned_to;
              if (driverName && (regular > 0 || small > 0)) {
                await updateDriverAttendanceJugs(driverName, regular, small, !!cleanOrderPayload.is_borrowed);
              }
            }
          } else {
            console.error('Error insertando venta offline:', error);
          }
        } catch (err) {
          console.error('Fallo de red en sincronización individual:', err);
        }
      }

      if (successfulIndexes.length > 0) {
        const remainingList = pendingList.filter((_, idx) => !successfulIndexes.includes(idx));
        if (remainingList.length > 0) {
          localStorage.setItem('pending_offline_sales', JSON.stringify(remainingList));
        } else {
          localStorage.removeItem('pending_offline_sales');
        }
        setOfflineSalesCount(remainingList.length);
        
        setNotification({
          type: 'success',
          message: `📶 ¡Sincronización Exitosa! Se subieron ${successfulIndexes.length} ventas pendientes de ruta.`
        });
      }
    } catch (err) {
      console.error('Error en proceso global de sincronización:', err);
    } finally {
      releaseOfflineSyncLock();
    }
  };

  // Load Data
  const fetchData = async () => {
    // Si ya cargamos del cache, no mostramos la pantalla de carga agresiva
    const hasCachedData = products.length > 0 && customers.length > 0;
    if (!hasCachedData) {
      setLoading(true);
    }
    
    try {
      // Fetch Products
      const { data: prodData, error: prodError } = await supabase
        .from('products')
        .select('*')
        .order('name');
      
      if (prodError) throw prodError;
      if (prodData) {
        setProducts(prodData);
        try {
          localStorage.setItem('pos_cache_products', JSON.stringify(prodData));
        } catch (_) {}
      }

      // Fetch Customers
      const { data: custData, error: custError } = await supabase
        .from('customers')
        .select('*')
        .order('name');
      
      if (custError) throw custError;
      if (custData) {
        setCustomers(custData);
        try {
          localStorage.setItem('pos_cache_customers', JSON.stringify(custData));
        } catch (_) {}
      }

      // Fetch Drivers from employees
      const { data: empData, error: empError } = await supabase
        .from('employees')
        .select('*')
        .order('name');
      
      if (empData) {
        setDrivers(empData.filter((e: any) => e.role === 'driver' || e.role === 'repartidor'));
      }
    } catch (e: any) {
      console.error('Error cargando catálogo POS:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // 1. Cargar caché súper rápido para respuesta instantánea de UI
    try {
      const cachedProducts = localStorage.getItem('pos_cache_products');
      const cachedCustomers = localStorage.getItem('pos_cache_customers');
      if (cachedProducts) {
        setProducts(JSON.parse(cachedProducts));
      }
      if (cachedCustomers) {
        setCustomers(JSON.parse(cachedCustomers));
      }
    } catch (_) {}

    // 2. Traer catálogo fresco en segundo plano
    fetchData();

    // 3. Sincronizar cola offline inmediatamente
    syncOfflineSales();

    // 4. Temporizador de autosincronización cada 20 segundos
    const interval = setInterval(() => {
      if (navigator.onLine) {
        syncOfflineSales();
      }
    }, 20000);

    // 5. Escuchar evento de red recuperada
    const handleOnline = () => {
      console.log('📶 Conexión recuperada. Sincronizando ventas...');
      syncOfflineSales();
    };

    window.addEventListener('online', handleOnline);

    return () => {
      clearInterval(interval);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  // Filter products based on search
  const filteredProducts = products.filter(p => 
    p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
    (p.description && p.description.toLowerCase().includes(productSearch.toLowerCase()))
  );

  // Filter customers based on search
  const filteredCustomers = customers.filter(c => 
    c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
    (c.phone && c.phone.includes(customerSearch))
  );

  // Cart Helpers
  const addToCart = (product: Product) => {
    const isSmallG = isSmallGarrafon(product.name);
    const isRegularG = isRegularGarrafon(product.name);

    if (userRole === 'driver' && (isSmallG || isRegularG)) {
      const trips = activeAttendance ? parseJsonFields(activeAttendance.last_location)?.trips || [] : [];
      const activeTrip = trips.find((t: any) => t.status === 'active');

      if (!activeTrip) {
        setNotification({
          type: 'success',
          message: 'ℹ️ Registrando venta en ruta. Recuerda iniciar un viaje para llevar control de inventario de camión.'
        });
      } else {
        const currentQtyInCart = getCartCount(product.id);
        let availableStock = 0;
        if (isSmallG) {
          availableStock = Math.max(0, (Number(activeTrip.loaded_qty_pequeno) || 0) - (Number(activeTrip.sold_qty_pequeno) || 0));
        } else {
          availableStock = Math.max(0, (Number(activeTrip.loaded_qty) || 0) - (Number(activeTrip.sold_qty) || 0));
        }

        if (currentQtyInCart >= availableStock && availableStock > 0) {
          setNotification({
            type: 'success',
            message: `⚠️ Excediendo carga inicial del viaje (${availableStock} disps). La venta se registrará de todos modos.`
          });
        }
      }
    }

    setCart(prevCart => {
      const existing = prevCart.find(item => item.product.id === product.id);
      if (existing) {
        return prevCart.map(item => 
          item.product.id === product.id 
            ? { ...item, quantity: item.quantity + 1 } 
            : item
        );
      }
      return [...prevCart, { product, quantity: 1 }];
    });
  };

  const removeFromCart = (product: Product) => {
    setCart(prevCart => {
      const existing = prevCart.find(item => item.product.id === product.id);
      if (existing) {
        if (existing.quantity <= 1) {
          return prevCart.filter(item => item.product.id !== product.id);
        }
        return prevCart.map(item => {
          if (item.product.id === product.id) {
            const newQty = item.quantity - 1;
            const newGiftQty = Math.min(item.giftQuantity || 0, newQty);
            return { ...item, quantity: newQty, giftQuantity: newGiftQty };
          }
          return item;
        });
      }
      return prevCart;
    });
  };

  const updateGiftQuantity = (productId: string, giftQuantity: number) => {
    setCart(prevCart => 
      prevCart.map(item => 
        item.product.id === productId 
          ? { ...item, giftQuantity: Math.min(giftQuantity, item.quantity) } 
          : item
      )
    );
  };

  const getCartCount = (productId: string): number => {
    const item = cart.find(i => i.product.id === productId);
    return item ? item.quantity : 0;
  };

  const clearCart = () => {
    setCart([]);
  };

  const getCartTotal = () => {
    return cart.reduce((total, item) => total + (item.product.price * Math.max(0, item.quantity - (item.giftQuantity || 0))), 0);
  };

  const handleSelectCustomer = (customer: Customer) => {
    setSelectedCustomer(customer);
    setManualCustomerName(customer.name);
    setManualCustomerPhone(customer.phone || '');
    setManualCustomerAddress(customer.address || 'Domicilio Registrado');
    setCustomerSearch(customer.name);
    setShowCustomerDropdown(false);
  };

  const handleClearCustomer = () => {
    setSelectedCustomer(null);
    setManualCustomerName('Venta Mostrador');
    setManualCustomerPhone('');
    setManualCustomerAddress('Mostrador');
    setCustomerSearch('');
  };

  // Prepare Virtual Ticket Modal Details (local state only, no DB write yet)
  const handleCheckout = () => {
    if (cart.length === 0) {
      setNotification({ type: 'error', message: 'Por favor, agrega al menos un producto al ticket.' });
      return;
    }

    if (isPickupOrder && !assignedDriverId) {
      setNotification({ type: 'error', message: 'Por favor, selecciona un repartidor registrado para el Pedido a Recoger.' });
      return;
    }

    setNotification(null);
    const total = getCartTotal();
    
    // Structure for generating virtual ticket
    const ticketItems = cart.map(item => {
      const isGiftPart = item.giftQuantity && item.giftQuantity > 0;
      return {
        name: isGiftPart 
          ? `${item.product.name} (incluye ${item.giftQuantity} de Obsequio)` 
          : item.product.name,
        quantity: item.quantity,
        price: item.product.price,
        giftQuantity: item.giftQuantity || 0
      };
    });

    // Ensure fallback is Venta Mostrador
    let finalCustomerName = manualCustomerName.trim();
    if (!finalCustomerName || finalCustomerName === 'Público General') {
      finalCustomerName = 'Venta Mostrador';
    }

    // Setup Generated Ticket Details in local state
    setGeneratedTicket({
      id: `V-${Math.floor(1000 + Math.random() * 9000)}`,
      customer_name: finalCustomerName,
      items: ticketItems,
      total: paymentMethod === 'gift' ? 0.00 : total,
      payment_method: paymentMethod === 'cash' ? 'Efectivo' : paymentMethod === 'gift' ? 'Obsequio / Regalo' : paymentMethod === 'debt' ? 'Debe / Crédito' : paymentMethod === 'borrowed' ? 'Garrafones Prestados (Fiado)' : paymentMethod === 'card' ? 'Tarjeta' : 'Transferencia',
      date: new Date().toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }),
      phone: manualCustomerPhone
    });

    setShowTicketModal(true);
  };

  // Actually Save the generated transaction in Supabase with Offline Support
  const handleSaveTransaction = async () => {
    if (!generatedTicket) return;

    setIsSubmitting(true);
    setNotification(null);

    const itemsDescription = generatedTicket.items.map(item => {
      return `${item.quantity}x ${item.name}`;
    }).join(', ');

    // Generate reliable random UUID to prevent duplicate submissions via race-conditions or offline-sync retires
    const generateOrderUUID = () => {
      try {
        if (typeof window !== 'undefined' && window.crypto && window.crypto.randomUUID) {
          return window.crypto.randomUUID();
        }
      } catch (_) {}
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    };

    const isActuallyDebt = posIsDebt && !isPickupOrder && generatedTicket.payment_method !== 'Obsequio / Regalo';
    const debtAmount = isActuallyDebt ? Number(generatedTicket.total) - Number(posAmountPaidToday) : 0;
    
    let orderStatus = isPickupOrder ? 'pickup_assigned' : 'delivered';
    let savePrice = isPickupOrder ? 0.00 : (generatedTicket.payment_method === 'Obsequio / Regalo' ? 0.00 : generatedTicket.total);
    let saveItems = isPickupOrder ? `[RECOGER DE CLIENTE-LAVADO] ${pickupJugsCount} Garrafones` : itemsDescription;
    
    if (generatedTicket.payment_method === 'Obsequio / Regalo') {
      saveItems = `${itemsDescription} [OBSEQUIO/REGALO]`;
    }

    if (paymentMethod === 'borrowed') {
      orderStatus = 'pending_payment';
      const totalJugsCount = cart.reduce((acc, item) => acc + item.quantity, 0);
      saveItems = `${itemsDescription} [GARRAFONES PRESTADOS FIADOS: ${totalJugsCount}]`;
    } else if (paymentMethod === 'card' && !isPickupOrder) {
      saveItems = `${saveItems} [MÉTODO DE PAGO: TARJETA]`;
    } else if (paymentMethod === 'transfer' && !isPickupOrder && !saveItems.toLowerCase().includes('transferencia')) {
      saveItems = `${saveItems} [MÉTODO DE PAGO: TRANSFERENCIA]`;
    }

    if (isActuallyDebt) {
      if (debtAmount <= 0) {
        orderStatus = 'delivered';
      } else if (Number(posAmountPaidToday) <= 0) {
        orderStatus = 'pending_payment';
        saveItems = `${itemsDescription} (Se debe)`;
      } else {
        orderStatus = 'delivered';
        savePrice = Number(posAmountPaidToday);
        saveItems = `${itemsDescription} [PAGO PARCIAL]`;
      }
    }

    const resolvedDriverName = (() => {
      if (isPickupOrder && assignedDriverName) return assignedDriverName;
      let baseRole = userRole;
      let sessionDriverName = userName || '';
      try {
        const backupStr = localStorage.getItem('quality_water_session_backup');
        if (backupStr) {
          const backup = JSON.parse(backupStr);
          if (backup?.userRole) baseRole = backup.userRole;
          if (!sessionDriverName && backup?.userName) sessionDriverName = backup.userName;
        }
        const qwSessionStr = localStorage.getItem('qw_session');
        if (qwSessionStr) {
          const qwSess = JSON.parse(qwSessionStr);
          if (!sessionDriverName && qwSess?.user_name) sessionDriverName = qwSess.user_name;
        }
      } catch (_) {}
      if (baseRole === 'driver' && userRole === 'operator') {
        return `${sessionDriverName || 'Empleado'} (Planta)`;
      }
      return userRole === 'driver' ? (sessionDriverName || 'Repartidor') : (sessionDriverName || 'Mostrador');
    })();

    let effectiveRoute = assignedRoute;
    if (!effectiveRoute) {
      if (userRole === 'driver' || (isPickupOrder && assignedDriverName)) {
        effectiveRoute = getOrderRoute({ assigned_to_name: resolvedDriverName });
      } else if (saleChannel === 'whatsapp') {
        effectiveRoute = '6.- WhatsApp';
      } else {
        effectiveRoute = '4.- Planta o Local';
      }
    }

    const finalSavedItems = saveItems.toLowerCase().includes('[ruta:')
      ? saveItems
      : `${saveItems} [Ruta: ${effectiveRoute}]`;

    const payload: any = {
      id: generateOrderUUID(),
      customer_name: isPickupOrder ? `🔄 [RECOGER] ${generatedTicket.customer_name}` : (generatedTicket.customer_name || 'Venta Mostrador'),
      address: userRole === 'driver' ? (manualCustomerAddress.trim() === 'Mostrador' ? 'Reparto' : manualCustomerAddress) : (saleChannel === 'whatsapp' ? 'Planta | WhatsApp' : 'Planta | Mostrador'),
      items: finalSavedItems,
      total_price: savePrice,
      status: orderStatus,
      source: isPickupOrder ? 'phone' : (saleChannel === 'whatsapp' ? 'whatsapp' : 'pos'),
      payment_method: paymentMethod === 'borrowed' ? 'Garrafones Prestados' : paymentMethod === 'transfer' ? 'transfer' : paymentMethod === 'card' ? 'card' : 'cash',
      is_borrowed: paymentMethod === 'borrowed',
      borrowed_jugs_count: paymentMethod === 'borrowed' ? cart.reduce((acc, item) => acc + item.quantity, 0) : 0,
      borrowed_paid: false,
      borrowed_status: paymentMethod === 'borrowed' ? 'pending' : null,
      assigned_to: (()=>{
        const raw = isPickupOrder && assignedDriverId ? assignedDriverId : null;
        return (typeof raw === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)) ? raw : null;
      })(),
      assigned_route: effectiveRoute,
      assigned_to_name: resolvedDriverName,
      created_at: new Date().toISOString()
    };

    const saveOffline = () => {
      try {
        const pendingStr = localStorage.getItem('pending_offline_sales');
        const pendingList = pendingStr ? JSON.parse(pendingStr) : [];
        pendingList.push({ ...payload, _tripSynced: true });
        
        // If there's partial debt split, save the second portion offline too
        if (isActuallyDebt && debtAmount > 0 && Number(posAmountPaidToday) > 0) {
          pendingList.push({
            id: generateOrderUUID(),
            customer_name: payload.customer_name,
            address: payload.address,
            items: `${itemsDescription} [SALDO PENDIENTE]`,
            total_price: debtAmount,
            status: 'pending_payment',
            source: payload.source,
            payment_method: 'cash',
            assigned_to: payload.assigned_to,
            assigned_to_name: payload.assigned_to_name,
            created_at: new Date().toISOString(),
            _tripSynced: true
          });
        }

        localStorage.setItem('pending_offline_sales', JSON.stringify(pendingList));
        setOfflineSalesCount(pendingList.length);
        
        // Simular éxito para liberar la interfaz del chofer inmediatamente
        const isFullUnpaidDebt = paymentMethod === 'borrowed' || (isActuallyDebt && Number(posAmountPaidToday) <= 0);
        updateDriverAttendanceJugs(payload.assigned_to_name || payload.assigned_to, undefined, undefined, isFullUnpaidDebt);
        clearCart();
        setShowTicketModal(false);
        setIsPickupOrder(false);
        setAssignedDriverId('');
        setAssignedDriverName('');
        setNotification({ 
          type: 'success', 
          message: '📶 Venta guardada en tu dispositivo (Modo Offline). Se subirá a la nube automáticamente cuando recuperes señal.' 
        });
        
        if (!selectedCustomer) {
          handleClearCustomer();
        }
      } catch (err) {
        console.error('Error guardando venta local offline:', err);
        alert('Error al guardar registro localmente: ' + err);
      }
    };

    // Si detectamos explícitamente sin internet, guardar directo sin esperar a Supabase
    if (!navigator.onLine) {
      console.log('Dispositivo desconectado (Offline). Guardando localmente...');
      saveOffline();
      setIsSubmitting(false);
      return;
    }

    try {
      // Timeout seguro de 15 segundos para dar tiempo suficiente a redes celulares 3G/4G en ruta
      const savePromise = safeInsertOrder(payload);

      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('TIMEOUT_CONEXION_DEBIL')), 15000)
      );

      const { error }: any = await Promise.race([savePromise, timeoutPromise]);

      if (error) throw error;

      // If online and there was a split debt, insert the second pending_payment order as well
      if (isActuallyDebt && debtAmount > 0 && Number(posAmountPaidToday) > 0) {
        const { error: insertErr } = await safeInsertOrder({
          customer_name: payload.customer_name,
          address: payload.address,
          items: `${itemsDescription} [SALDO PENDIENTE]`,
          total_price: debtAmount,
          status: 'pending_payment',
          source: payload.source,
          payment_method: 'cash',
          assigned_to: payload.assigned_to,
          assigned_to_name: payload.assigned_to_name,
          created_at: new Date().toISOString()
        });
        if (insertErr) {
          console.warn('Error inserting secondary pending_payment split in POS:', insertErr);
        }
      }

      // Clear operational states on success
      const isFullUnpaidDebt = paymentMethod === 'borrowed' || (isActuallyDebt && Number(posAmountPaidToday) <= 0);
      await updateDriverAttendanceJugs(payload.assigned_to_name || payload.assigned_to, undefined, undefined, isFullUnpaidDebt);
      clearCart();
      setShowTicketModal(false);
      setIsPickupOrder(false);
      setPickupJugsCount(1);
      setAssignedDriverId('');
      setAssignedDriverName('');
      setNotification({ 
        type: 'success', 
        message: isPickupOrder ? '¡Pedido a recoger registrado y asignado con éxito!' : '¡Venta registrada con éxito en la base de datos!' 
      });

      if (!selectedCustomer) {
        handleClearCustomer();
      }
    } catch (e: any) {
      console.warn('Conexión inestable o error de base de datos. Guardando venta offline para posterior sincronización:', e);
      saveOffline();
    } finally {
      setIsSubmitting(false);
    }
  };

  // Share receipt via WhatsApp API
  const handleShareWhatsApp = () => {
    if (!generatedTicket) return;

    let textMessage = `💧 *QUALITY WATER* 💧\n`;
    textMessage += `=========================\n`;
    textMessage += `📄 *TICKET DE Venta* (#${generatedTicket.id})\n`;
    textMessage += `📅 *Fecha:* ${generatedTicket.date}\n`;
    textMessage += `👤 *Cliente:* ${generatedTicket.customer_name}\n`;
    if (userRole === 'driver') {
      textMessage += `🚚 *Modalidad:* Reparto / Entrega\n`;
    } else {
      textMessage += `🏢 *Modalidad:* Mostrador / Planta\n`;
    }
    textMessage += `=========================\n`;
    textMessage += `🛍️ *PRODUCTOS:* \n`;
    
    generatedTicket.items.forEach(item => {
      textMessage += `• ${item.quantity}x ${item.name} ($${(item.price * item.quantity).toFixed(2)})\n`;
    });
    
    textMessage += `=========================\n`;
    textMessage += `💰 *TOTAL A PAGAR:* $${generatedTicket.total.toFixed(2)}\n`;
    textMessage += `💳 *MÉTODO DE PAGO:* ${generatedTicket.payment_method}\n`;
    textMessage += `=========================\n`;
    textMessage += `¡Gracias por su preferencia! 🌊\n`;
    textMessage += `📍 Purificadora Quality Water 💦`;

    const encodedText = encodeURIComponent(textMessage);
    const whatsappPhone = generatedTicket.phone ? generatedTicket.phone.replace(/\D/g, '') : '';
    
    // API link: support both target number if provided or simple send
    const link = whatsappPhone 
      ? `https://api.whatsapp.com/send?phone=${whatsappPhone}&text=${encodedText}`
      : `https://api.whatsapp.com/send?text=${encodedText}`;

    openExternalLink(link);
  };

  return (
    <div className="flex flex-col xl:flex-row gap-6 pb-24 h-full min-h-[calc(100vh-140px)]">
      
      {/* LEFT SECTION: Large Product Buttons Catalog */}
      <div className="flex-1 space-y-6 flex flex-col min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-black text-slate-800 dark:text-white tracking-tight uppercase italic flex items-center gap-2">
              <ShoppingBag className="text-sky-500 animate-bounce shrink-0" size={32} />
              Registro de <span className="text-sky-500">Ventas (POS)</span>
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-slate-500 dark:text-slate-400 font-bold italic uppercase text-[10px] tracking-wider">
                {userRole === 'driver' ? 'PUNTO DE VENTA EN RUTA' : 'PUNTO DE VENTA EN MOSTRADOR'}
              </p>
              {offlineSalesCount > 0 && (
                <div className="px-2.5 py-0.5 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-full text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 animate-pulse">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
                  {offlineSalesCount} por sincronizar offline
                </div>
              )}
            </div>
          </div>

          {/* Search bar inside Catalog */}
          <div className="relative max-w-xs w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              placeholder="Buscar producto..."
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-100 dark:bg-slate-800 border-none rounded-xl focus:ring-2 focus:ring-sky-500 text-sm font-bold text-slate-700 dark:text-slate-200"
            />
            {productSearch && (
              <button 
                onClick={() => setProductSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Garrafones Asignados Section for Delivery Drivers */}
        {userRole === 'driver' && (() => {
          const trips = activeAttendance ? parseJsonFields(activeAttendance.last_location)?.trips || [] : [];
          const activeTrip = trips.find((t: any) => t.status === 'active');
          return (
            <div className="bg-gradient-to-br from-sky-500 to-blue-600 text-white p-6 rounded-3xl shadow-lg shadow-sky-500/10 space-y-4">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-white/10 rounded-xl">
                    <Truck size={22} className="text-sky-100" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base tracking-tight uppercase">Garrafones Asignados</h3>
                    <p className="text-[10px] text-sky-100/80 font-bold uppercase tracking-wider">Inventario en ruta de tu viaje actual</p>
                  </div>
                </div>
                <span className="px-3 py-1 bg-white/20 text-white rounded-full text-[10px] font-black uppercase tracking-wider">
                  {activeTrip ? `Viaje #${activeTrip.trip_number}` : 'Sin Viaje Activo'}
                </span>
              </div>

              {activeTrip ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="bg-white/10 p-3 rounded-2xl border border-white/5">
                      <span className="text-[9px] font-black text-sky-100 uppercase block tracking-wider">Cargados</span>
                      <span className="text-xl font-black block mt-1">{activeTrip.loaded_qty}</span>
                    </div>
                    <div className="bg-white/10 p-3 rounded-2xl border border-white/5">
                      <span className="text-[9px] font-black text-sky-100 uppercase block tracking-wider">Vendidos</span>
                      <span className="text-xl font-black block mt-1">{activeTrip.sold_qty || 0}</span>
                    </div>
                    <div className="bg-sky-500/30 p-3 rounded-2xl border border-sky-400/20">
                      <span className="text-[9px] font-black text-sky-100 uppercase block tracking-wider">
                        {activeTrip.status === 'active' ? 'Sin Vender (Ruta)' : 'Sin Vender (Dev.)'}
                      </span>
                      <span className="text-xl font-black block mt-1 text-yellow-300">
                        {activeTrip.status === 'active' 
                          ? Math.max(0, activeTrip.loaded_qty - (activeTrip.sold_qty || 0))
                          : (activeTrip.returned_unsold_qty || 0)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-between items-center text-[10px] text-sky-100/90 font-bold bg-white/5 p-2 px-3 rounded-xl">
                    <span>Estado del viaje:</span>
                    <span className={`uppercase font-black ${activeTrip.status === 'active' ? 'text-amber-300 animate-pulse' : 'text-emerald-300'}`}>
                      {activeTrip.status === 'active' ? 'En Ruta (Por Liquidar)' : 'Viaje Retornado / Liquidado'}
                    </span>
                  </div>

                  {/* Progress Bar of Jugs sold */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[10px] font-black uppercase tracking-wider text-sky-100">
                      <span>Progreso de Venta del Viaje</span>
                      <span>
                        {Math.round(((activeTrip.sold_qty || 0) / activeTrip.loaded_qty) * 100)}%
                      </span>
                    </div>
                    <div className="w-full bg-white/10 h-3 rounded-full overflow-hidden border border-white/5">
                      <div 
                        className="bg-emerald-400 h-full transition-all duration-500"
                        style={{ width: `${Math.min(100, ((activeTrip.sold_qty || 0) / activeTrip.loaded_qty) * 100)}%` }}
                      />
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setCloseTripUnsold(Math.max(0, activeTrip.loaded_qty - (activeTrip.sold_qty || 0)));
                      setCloseTripEmpty(activeTrip.sold_qty || 0);
                      setCloseTripUnsoldPequeno(Math.max(0, (activeTrip.loaded_qty_pequeno || 0) - (activeTrip.sold_qty_pequeno || 0)));
                      setCloseTripEmptyPequeno(activeTrip.sold_qty_pequeno || 0);
                      setShowCloseTripModal(true);
                    }}
                    className="w-full mt-2 bg-amber-400 hover:bg-amber-500 text-slate-900 text-xs font-black uppercase py-3 rounded-2xl transition-all shadow-md active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 size={14} /> Cerrar Caja / Liquidar Ruta 🚚
                  </button>
                </div>
              ) : (
                <div className="bg-white/10 p-4 rounded-2xl border border-white/5 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
                  <div>
                    <p className="text-xs font-extrabold uppercase">No tienes un viaje activo hoy</p>
                    <p className="text-[10px] text-sky-100/70 font-bold mt-0.5">Para poder vender, necesitas iniciar un viaje de garrafones.</p>
                  </div>
                  {userRole !== 'driver' ? (
                    <button
                      onClick={async () => {
                        const numStr = prompt('Iniciar Viaje de Ruta\n\n¿Con cuántos garrafones llenos sales de planta en este viaje?', '20');
                        if (numStr !== null) {
                          const qty = Number(numStr);
                          if (isNaN(qty) || qty <= 0) {
                            alert('Error: Por favor ingresa un número válido mayor a 0');
                          } else {
                            await handleInitializeTrip(qty);
                          }
                        }
                      }}
                      className="px-4 py-2 bg-white text-blue-600 hover:bg-sky-50 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all active:scale-95 shadow-md shrink-0 cursor-pointer"
                    >
                      + Iniciar Viaje
                    </button>
                  ) : (
                    <span className="text-[10px] bg-white/10 px-3 py-1.5 rounded-xl font-bold uppercase tracking-wider text-sky-100">
                      Carga asignada por Planta
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Global Notifications inside POS */}
        {notification && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`p-4 rounded-xl flex items-center justify-between gap-3 text-sm font-semibold border ${
              notification.type === 'success' 
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400' 
                : 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400'
            }`}
          >
            <div className="flex items-center gap-2">
              {notification.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
              <span>{notification.message}</span>
            </div>
            <button onClick={() => setNotification(null)} className="text-slate-400 hover:text-slate-600">
              <X size={16} />
            </button>
          </motion.div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center p-12 flex-1 text-slate-400">
            <Loader2 className="animate-spin mb-3 text-sky-500" size={32} />
            <p className="font-bold uppercase tracking-widest text-xs">Cargando catálogo...</p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-12 text-center bg-slate-50 dark:bg-slate-900 rounded-3xl border-2 border-dashed border-slate-200 dark:border-slate-800 flex-1 flex flex-col justify-center items-center">
            <ShoppingBag className="mx-auto mb-4 text-slate-300 dark:text-slate-700" size={48} />
            <p className="font-black text-slate-700 dark:text-slate-300 uppercase italic">No se encontraron productos</p>
            <p className="text-slate-400 mt-1 text-xs">Agrega productos en el módulo de Inventario para mostrarlos en el POS.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 overflow-y-auto no-scrollbar max-h-[60vh] xl:max-h-none">
            {filteredProducts.map((prod) => {
              const qty = getCartCount(prod.id);
              return (
                <motion.div
                  key={prod.id}
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => addToCart(prod)}
                  className={`relative p-6 rounded-3xl cursor-pointer select-none border-2 transition-all overflow-hidden flex flex-col justify-between min-h-[140px] shadow-sm ${
                    qty > 0 
                      ? 'bg-sky-50 dark:bg-sky-950/20 border-sky-500' 
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-sky-300'
                  }`}
                >
                  {/* Badge quantity counter inside card */}
                  {qty > 0 && (
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      className="absolute top-3 right-3 bg-sky-500 text-white min-w-8 h-8 rounded-full flex items-center justify-center font-black text-sm z-10 shadow-md border-2 border-white dark:border-slate-900 animate-pulse"
                    >
                      {qty}
                    </motion.div>
                  )}

                  <div className="space-y-1 pr-6">
                    <h3 className="font-extrabold text-slate-800 dark:text-slate-100 text-lg uppercase leading-none tracking-tight">
                      {prod.name}
                    </h3>
                    <p className="text-[11px] font-bold text-slate-400 uppercase italic line-clamp-2">
                      {prod.description || 'Sin descripción'}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between">
                    <div className="text-2xl font-black text-slate-800 dark:text-white flex items-center">
                      <span className="text-sky-500 text-sm font-black mr-0.5">$</span>
                      {prod.price.toFixed(2)}
                    </div>

                    {/* Touch Friendly Action Buttons to change quantities from the Card */}
                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      {qty > 0 && (
                        <button
                          onClick={() => removeFromCart(prod)}
                          className="w-10 h-10 bg-rose-500 text-white rounded-xl flex items-center justify-center hover:bg-rose-600 transition-colors shadow-md shadow-rose-500/10 active:scale-95"
                          title="Disminuir"
                        >
                          <Minus size={18} strokeWidth={2.5} />
                        </button>
                      )}
                      
                      <button
                        onClick={() => addToCart(prod)}
                        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors shadow-md active:scale-95 ${
                          qty > 0 
                            ? 'bg-sky-500 hover:bg-sky-600 text-white shadow-sky-500/10' 
                            : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200'
                        }`}
                        title="Agregar"
                      >
                        <Plus size={18} strokeWidth={2.5} />
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* RIGHT SECTION: Cart list, customer details, checkout, receipt creation */}
      <div className="w-full xl:w-[400px] flex flex-col shrink-0 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl flex flex-col overflow-hidden h-full flex-1">
          
          <div className="p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/20 flex justify-between items-center">
            <h2 className="text-sm font-black text-slate-500 dark:text-slate-400 uppercase tracking-widest flex items-center gap-2">
              <ShoppingBag size={18} className="text-sky-500" />
              TICKET / CARRITO
            </h2>
            {cart.length > 0 && (
              <button 
                onClick={clearCart}
                className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 px-2.5 py-1.5 rounded-lg transition-colors"
              >
                <Trash2 size={12} />
                Vaciar
              </button>
            )}
          </div>

          <div className="flex-1 p-6 space-y-5 overflow-y-auto max-h-[520px] lg:max-h-[60vh] xl:max-h-none">
            {/* Customer Lookup and Assignment */}
            <div className="space-y-2 relative">
              <label className="text-[11px] font-black text-slate-400 uppercase tracking-wider block">
                Cliente <span className="text-sky-500 font-bold normal-case italic">(Opcional - Venta Mostrador)</span>
              </label>

              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                <input
                  type="text"
                  placeholder="Buscar cliente registrado o escribir nombre libre..."
                  value={customerSearch}
                  onFocus={() => setShowCustomerDropdown(true)}
                  onChange={(e) => {
                    setCustomerSearch(e.target.value);
                    setManualCustomerName(e.target.value);
                    setShowCustomerDropdown(true);
                  }}
                  className="w-full pl-9 pr-8 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:ring-2 focus:ring-sky-500 text-sm font-bold text-slate-700 dark:text-slate-200"
                />
                
                {customerSearch && (
                  <button
                    onClick={handleClearCustomer}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Suggestions Dropdown for existing customers */}
              <AnimatePresence>
                {showCustomerDropdown && (customerSearch !== '' || customers.length > 0) && (
                  <motion.div
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 5 }}
                    className="absolute left-0 right-0 mt-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden z-30 max-h-48 overflow-y-auto"
                  >
                    <div className="bg-slate-50 dark:bg-slate-950 p-2 text-[10px] font-black uppercase text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      Coincidencias en Base de Datos
                    </div>
                    {filteredCustomers.length === 0 ? (
                      <div className="p-3 text-xs italic text-slate-500 text-center">
                        Ningún cliente guardado coincide. Se registrará como cliente libre.
                      </div>
                    ) : (
                      filteredCustomers.map(c => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectCustomer(c)}
                          className="w-full text-left p-3 hover:bg-sky-50/50 dark:hover:bg-slate-800 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 last:border-none transition-colors"
                        >
                          <div>
                            <p className="font-bold text-xs text-slate-800 dark:text-slate-200 uppercase">{c.name}</p>
                            <p className="text-[10px] text-slate-400">{c.address || 'Sin dirección'}</p>
                          </div>
                          {c.phone && (
                            <span className="text-[10px] font-mono text-sky-500">{c.phone}</span>
                          )}
                        </button>
                      ))
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Close lookup background */}
              {showCustomerDropdown && (
                <div className="fixed inset-0 z-20" onClick={() => setShowCustomerDropdown(false)} />
              )}

              {/* Selected Customer indicator badge or free input metadata details */}
               {selectedCustomer ? (
                <div className="flex flex-col gap-2 bg-sky-500/10 border border-sky-500/20 rounded-xl p-3">
                  <div className="flex items-start justify-between">
                    <div className="space-y-0.5">
                      <p className="text-xs font-black text-sky-700 dark:text-sky-400 capitalize">
                        ✓ CLIENTE SELECCIONADO
                      </p>
                      <p className="text-xs font-black text-slate-700 dark:text-slate-300">
                        {selectedCustomer.name}
                      </p>
                      {selectedCustomer.phone && (
                        <p className="text-[10px] text-slate-500 flex items-center gap-1 font-mono">
                          <Phone size={10} /> {selectedCustomer.phone}
                        </p>
                      )}
                    </div>
                    <button 
                      onClick={handleClearCustomer}
                      className="text-sky-600 dark:text-sky-400 hover:text-rose-500 hover:bg-rose-500/10 p-1.5 rounded-lg transition-colors"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  
                  {customerPendingDebts.length > 0 && (
                    <div className="mt-1 p-2 bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-lg flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-rose-600 dark:text-rose-400 font-extrabold uppercase">ADEUDO ACUMULADO:</span>
                        <span className="text-rose-700 dark:text-rose-300 font-black">${customerPendingDebts.reduce((acc, o) => acc + (Number(o.total_price) || 0), 0).toFixed(2)} pesos</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const totalD = customerPendingDebts.reduce((acc, o) => acc + (Number(o.total_price) || 0), 0);
                          setPosDebtPaymentAmount(totalD);
                          setShowPOSDebtModal(true);
                        }}
                        className="w-full mt-1 py-1 px-2 bg-rose-600 hover:bg-rose-700 text-white font-black text-[9px] uppercase tracking-wider rounded-md transition-all flex items-center justify-center gap-1 active:scale-[0.98]"
                      >
                        <DollarSign size={10} /> Liquidar / Abonar Adeudo
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="border border-dashed border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="text-[9px] font-bold text-slate-400 uppercase tracking-tight block">Telf. WhatsApp (Opcional)</label>
                      <input 
                        type="text" 
                        placeholder="Ej. 5512345678"
                        value={manualCustomerPhone}
                        onChange={(e) => setManualCustomerPhone(e.target.value)}
                        className="w-full bg-transparent border-b border-slate-200 dark:border-slate-800 focus:border-sky-500 text-xs font-bold font-mono py-1 text-slate-700 dark:text-slate-200 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] font-bold text-slate-400 uppercase tracking-tight block">Dirección o Ruta</label>
                      <input 
                        type="text" 
                        placeholder="Mostrador/Calle"
                        value={manualCustomerAddress}
                        onChange={(e) => setManualCustomerAddress(e.target.value)}
                        className="w-full bg-transparent border-b border-slate-200 dark:border-slate-800 focus:border-sky-500 text-xs font-bold py-1 text-slate-700 dark:text-slate-200 outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Selected items in current transaction */}
            <div className="space-y-3">
              <label className="text-[11px] font-black text-slate-400 uppercase tracking-wider block">
                Artículos Agregados
              </label>

              {cart.length === 0 ? (
                <div className="py-8 text-center text-slate-400 bg-slate-50 dark:bg-slate-950/20 rounded-2xl border-2 border-dashed border-slate-100 dark:border-slate-800">
                  <ShoppingBag className="mx-auto mb-2 text-slate-300" size={32} />
                  <p className="font-bold uppercase tracking-tight text-[11px] italic">Carrito vacío</p>
                  <p className="text-[9px] mt-0.5">Agrega productos tocando las tarjetas de la izquierda.</p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[220px] overflow-y-auto no-scrollbar">
                  {cart.map((item) => (
                    <div 
                      key={item.product.id}
                      className="bg-slate-50 dark:bg-slate-950 p-3 rounded-2xl border border-slate-100 dark:border-slate-800 flex items-center justify-between"
                    >
                      <div className="space-y-0.5 min-w-0 flex-1 pr-2">
                        <p className="font-extrabold text-xs text-slate-800 dark:text-slate-200 uppercase truncate">
                          {item.product.name}
                        </p>
                        <p className="text-[10px] font-black text-sky-500 tracking-tight font-mono">
                          {item.quantity} x ${item.product.price.toFixed(2)}
                          {item.giftQuantity && item.giftQuantity > 0 ? (
                            <span className="ml-1.5 text-emerald-600 dark:text-emerald-400 font-extrabold uppercase bg-emerald-50 dark:bg-emerald-950/50 px-1 py-0.5 rounded text-[8px]">
                              ({item.quantity - item.giftQuantity} Cobrado)
                            </span>
                          ) : null}
                        </p>

                        {/* Selector de Obsequio */}
                        <div className="mt-1 flex items-center gap-1.5">
                          <span className="text-[9px] font-black uppercase text-emerald-600 dark:text-emerald-400 tracking-wider flex items-center gap-0.5">
                            <Gift size={10} strokeWidth={2.5} className="text-emerald-500 shrink-0" />
                            Regalo:
                          </span>
                          <select
                            id={`gift-select-${item.product.id}`}
                            value={item.giftQuantity || 0}
                            onChange={(e) => {
                              const gQty = parseInt(e.target.value) || 0;
                              updateGiftQuantity(item.product.id, gQty);
                            }}
                            className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded font-black text-[9px] text-emerald-700 dark:text-emerald-300 px-1 py-0.5 focus:ring-1 focus:ring-emerald-500 focus:outline-none cursor-pointer h-5"
                          >
                            {Array.from({ length: item.quantity + 1 }).map((_, idx) => (
                              <option key={idx} value={idx}>{idx} Unid.</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => removeFromCart(item.product)}
                          className="w-7 h-7 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-center hover:bg-rose-500 hover:text-white hover:border-rose-500 transition-colors"
                        >
                          <Minus size={12} strokeWidth={3} />
                        </button>
                        
                        <span className="w-6 text-center font-extrabold text-xs text-slate-800 dark:text-slate-100">
                          {item.quantity}
                        </span>

                        <button
                          onClick={() => addToCart(item.product)}
                          className="w-7 h-7 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-center hover:bg-sky-500 hover:text-white hover:border-sky-500 transition-colors"
                        >
                          <Plus size={12} strokeWidth={3} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Payment Options */}
            <div className="space-y-2">
              <label className="text-[11px] font-black text-slate-400 uppercase tracking-wider block">
                Método de Pago
              </label>
              <div className="grid grid-cols-5 gap-1">
                {[
                  { id: 'cash', label: 'Efectivo', icon: DollarSign, disabled: false },
                  { id: 'gift', label: 'Obsequio', icon: Gift, disabled: false },
                  { id: 'debt', label: 'Debe', icon: AlertCircle, disabled: false },
                  { id: 'borrowed', label: 'Prestados', icon: PackageCheck, disabled: false },
                  { id: 'transfer', label: 'Transf.', icon: Share2, disabled: false }
                ].map((meth) => {
                  const Icon = meth.icon;
                  const active = paymentMethod === meth.id;
                  return (
                    <button
                      key={meth.id}
                      disabled={meth.disabled}
                      type="button"
                      onClick={() => {
                        if (!meth.disabled) {
                          setPaymentMethod(meth.id as any);
                          if (meth.id === 'debt') {
                            setPosIsDebt(true);
                            setPosAmountPaidToday(0);
                          } else {
                            setPosIsDebt(false);
                            setPosAmountPaidToday(0);
                          }
                        }
                      }}
                      className={`py-2 px-1 rounded-xl flex flex-col items-center gap-1 border-2 transition-all ${
                        meth.disabled
                          ? 'opacity-35 cursor-not-allowed bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400 text-[9px]'
                          : active 
                            ? 'bg-sky-500 border-sky-500 text-white font-black' 
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-800 hover:border-sky-300 hover:text-slate-700'
                      }`}
                    >
                      <Icon size={16} />
                      <span className="text-[9px] uppercase font-bold tracking-tight text-center">{meth.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Input de Pago Parcial para Adeudos incorporado directamente */}
              {paymentMethod === 'debt' && (
                <motion.div 
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="space-y-2 p-3 bg-rose-50 dark:bg-rose-950/20 rounded-xl border border-rose-200 dark:border-rose-900/40 text-left mt-2 animate-fade-in"
                >
                  <p className="text-[9px] font-black text-rose-800 dark:text-rose-300 uppercase tracking-wider leading-tight">
                    El cliente quedará a deber. Ingresa el abono/pago que realiza hoy (deja en 0 si no abona nada):
                  </p>
                  <div className="flex justify-between items-center text-xs gap-2">
                    <span className="text-[10px] font-black text-slate-500 uppercase">Abono de Hoy ($):</span>
                    <input 
                      type="number"
                      min="0"
                      max={getCartTotal()}
                      step="0.01"
                      value={posAmountPaidToday}
                      onChange={(e) => setPosAmountPaidToday(Math.min(getCartTotal(), Math.max(0, parseFloat(e.target.value) || 0)))}
                      className="w-24 p-1 rounded-lg font-black text-xs text-right border border-slate-200 dark:border-slate-800 focus:ring-2 focus:ring-sky-500 outline-none bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[9px] font-black bg-white dark:bg-slate-900/40 p-2 rounded-lg border border-rose-100 dark:border-rose-900/20">
                    <div>
                      <span className="text-emerald-600 block">ABONA HOY:</span>
                      <span className="text-xs font-black text-slate-800 dark:text-white">${posAmountPaidToday.toFixed(2)}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-rose-600 block">SALDO RESTANTE:</span>
                      <span className="text-xs font-black text-rose-600">${Math.max(0, getCartTotal() - posAmountPaidToday).toFixed(2)}</span>
                    </div>
                  </div>
                </motion.div>
              )}
            </div>
            
            {/* Pedidos a Recoger (Wash & Return) Option */}
            <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3">
              <label className="flex items-center gap-2 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={isPickupOrder}
                  onChange={(e) => {
                    setIsPickupOrder(e.target.checked);
                    if (!e.target.checked) {
                      setAssignedDriverId('');
                      setAssignedDriverName('');
                    }
                  }}
                  className="rounded border-slate-300 dark:border-slate-800 text-sky-500 focus:ring-sky-450 w-4 h-4 cursor-pointer"
                />
                <span className="text-xs font-black text-slate-700 dark:text-slate-300 uppercase tracking-wide group-hover:text-amber-500 transition-colors">
                  🔄 Pedido a Recoger (Lavado)
                </span>
              </label>
              
              {isPickupOrder && (
                <div className="bg-amber-50 dark:bg-amber-950/20 p-3 rounded-xl border border-amber-200/50 space-y-3 animate-fade-in text-left">
                  <p className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase tracking-wider leading-tight">
                    El valor de este pedido ($0.00 / variable) no sumará al corte de caja hasta que el repartidor regrese a planta y se corroboren las entregas.
                  </p>
                  
                  {/* Selector de cantidad de garrafones a recolectar */}
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-amber-800 dark:text-amber-300 uppercase tracking-widest block">
                      Cant. Garrafones a Recolectar (Lavado)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button 
                        type="button"
                        onClick={() => setPickupJugsCount(Math.max(1, pickupJugsCount - 1))}
                        className="w-8 h-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-705 dark:text-slate-300 font-extrabold rounded-lg flex items-center justify-center text-sm active:scale-95 transition-all hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        -
                      </button>
                      <input 
                        type="number"
                        min="1"
                        required
                        value={pickupJugsCount}
                        onChange={(e) => setPickupJugsCount(Math.max(1, parseInt(e.target.value) || 1))}
                        className="flex-1 text-center font-black bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 h-8 rounded-lg focus:ring-2 focus:ring-sky-500 focus:outline-none text-xs text-slate-800 dark:text-white"
                      />
                      <button 
                        type="button"
                        onClick={() => setPickupJugsCount(pickupJugsCount + 1)}
                        className="w-8 h-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-705 dark:text-slate-300 font-extrabold rounded-lg flex items-center justify-center text-sm active:scale-95 transition-all hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1 pt-1.5 border-t border-amber-200/30 dark:border-amber-800/30">
                    <label className="text-[10px] font-black text-amber-850 dark:text-amber-300 uppercase tracking-widest block">
                      Seleccionar Repartidor Asignado
                    </label>
                    <select
                      value={assignedDriverId}
                      onChange={(e) => {
                        const drv = drivers.find(d => d.id === e.target.value);
                        setAssignedDriverId(e.target.value);
                        setAssignedDriverName(drv ? drv.name : '');
                      }}
                      className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-bold text-slate-800 dark:text-white focus:ring-2 focus:ring-sky-500 focus:outline-none cursor-pointer"
                    >
                      <option value="">-- Seleccionar Repartidor --</option>
                      {drivers.map(drv => (
                        <option key={drv.id} value={drv.id}>
                          {drv.name.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Canal de venta selector for Plant role / Operators */}
            {userRole !== 'driver' && (
              <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                <label className="text-[10px] font-black uppercase text-slate-400 block text-left">
                  Canal de Venta (Venta en Planta)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSaleChannel('mostrador');
                      if (userRole !== 'driver') setAssignedRoute('4.- Planta o Local');
                    }}
                    className={`py-2 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all border ${
                      saleChannel === 'mostrador'
                        ? 'bg-sky-500 border-sky-500 text-white shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-900'
                    }`}
                  >
                    🏪 Mostrador
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSaleChannel('whatsapp');
                      setAssignedRoute('6.- WhatsApp');
                    }}
                    className={`py-2 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all border ${
                      saleChannel === 'whatsapp'
                        ? 'bg-emerald-500 border-emerald-500 text-white shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-900'
                    }`}
                  >
                    💬 WhatsApp
                  </button>
                </div>
              </div>
            )}

            {/* Selector de Ruta / Departamento para imputación inmediata */}
            <div className="space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-3 text-left">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-black uppercase text-slate-400 block tracking-wider">
                  📍 Ruta / Departamento de Venta
                </label>
                {userRole === 'driver' && (
                  <span className="text-[9px] font-black text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 px-2 py-0.5 rounded-md uppercase">
                    Tu Ruta
                  </span>
                )}
              </div>
              <select
                value={assignedRoute}
                onChange={(e) => setAssignedRoute(e.target.value)}
                className="w-full p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-black text-slate-800 dark:text-white focus:ring-2 focus:ring-sky-500 focus:outline-none cursor-pointer"
              >
                <option value="1.- Santa Cruz">1.- Santa Cruz</option>
                <option value="2.- San Miguel-Centro">2.- San Miguel-Centro</option>
                <option value="3.- La Francia-Los Reyes">3.- La Francia-Los Reyes</option>
                <option value="4.- Planta o Local">4.- Planta o Local</option>
                <option value="5.- Llamadas Telefónicas">5.- Llamadas Telefónicas</option>
                <option value="6.- WhatsApp">6.- WhatsApp</option>
              </select>
            </div>
            
          </div>

          {/* Pricing summary footer and checkout triggers */}
          <div className="p-6 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/20 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none">TOTAL A COBRAR</p>
                <p className="text-[11px] font-bold text-slate-400 uppercase italic mt-1">Con IVA incluido</p>
              </div>
              <div className="text-3xl font-black text-slate-800 dark:text-white flex items-center font-mono">
                <span className="text-sky-500 text-lg mr-0.5">$</span>
                {getCartTotal().toFixed(2)}
              </div>
            </div>

            <button
              onClick={handleCheckout}
              disabled={isSubmitting || cart.length === 0}
              className={`w-full py-4 rounded-2xl flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider transition-all shadow-lg active:scale-[0.98] ${
                cart.length === 0 
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed shadow-none' 
                  : 'bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-600 hover:to-indigo-600 text-white shadow-sky-500/20 hover:shadow-indigo-500/20'
              }`}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="animate-spin text-white" size={18} />
                  <span>Registrando Venta...</span>
                </>
              ) : (
                <>
                  <Check size={18} strokeWidth={3} />
                  <span>REGISTRAR VENTA & COBRAR</span>
                </>
              )}
            </button>
          </div>

        </div>
      </div>

      {/* TICKET AND RECEIPT VIRTUAL MODAL */}
      <AnimatePresence>
        {showTicketModal && generatedTicket && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            {/* Modal backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowTicketModal(false)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />

            {/* Virtual Receipt Sheet */}
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 15 }}
              className="relative bg-white border border-slate-200 max-w-sm w-full rounded-2xl overflow-hidden shadow-2xl flex flex-col z-50 text-slate-800 max-h-[92vh] md:max-h-[88vh]"
            >
              {/* Header */}
              <div className="p-4 bg-white border-b border-slate-100 flex justify-between items-center shrink-0">
                <span className="text-[10px] font-black uppercase text-sky-500 tracking-wider">COMPROBANTE DE VENTA (SISTEMA)</span>
                <button 
                  onClick={() => setShowTicketModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Scrollable Container */}
              <div className="flex-1 overflow-y-auto scrollbar-thin">
                {/* Pure White Background Plain Ticket */}
                <div className="p-6 space-y-6 bg-white select-all font-sans text-xs text-slate-800 border-b border-dashed border-slate-200">
                  <div className="text-center space-y-1 pb-4 border-b border-slate-100">
                    <div className="w-12 h-12 bg-sky-500/10 text-sky-600 rounded-full flex items-center justify-center mx-auto mb-2">
                      <ShoppingBag size={24} />
                    </div>
                    <h3 className="font-extrabold text-lg text-slate-950 uppercase tracking-tight">QUALITY WATER</h3>
                    <p className="text-[10px] text-slate-500 font-semibold uppercase">Purificación de Agua de Calidad 💧</p>
                    <p className="text-[10px] text-emerald-600 font-bold uppercase">¡Venta Registrada con Éxito!</p>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-700">
                    <div className="flex justify-between"><span className="text-slate-400 font-bold uppercase text-[9px]">No. Ticket:</span> <span className="font-bold text-slate-900">#{generatedTicket.id}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400 font-bold uppercase text-[9px]">Fecha:</span> <span className="text-slate-800 font-semibold">{generatedTicket.date}</span></div>
                    <div className="flex justify-between"><span className="text-slate-400 font-bold uppercase text-[9px]">Cliente:</span> <span className="font-bold text-slate-900 uppercase truncate max-w-[150px]">{generatedTicket.customer_name}</span></div>
                    {generatedTicket.phone && (
                      <div className="flex justify-between"><span className="text-slate-400 font-bold uppercase text-[9px]">WhatsApp:</span> <span className="text-slate-800 font-bold font-mono">{generatedTicket.phone}</span></div>
                    )}
                    <div className="flex justify-between"><span className="text-slate-400 font-bold uppercase text-[9px]">Atendido por:</span> <span className="font-bold text-slate-800">{userRole === 'driver' ? 'Repartidor (Ruta)' : 'Operador (Planta Mostrador)'}</span></div>
                  </div>

                  <div className="space-y-2 pt-3 border-t border-slate-100">
                    <div className="flex justify-between font-bold text-slate-900 text-xs pb-1 border-b border-slate-100">
                      <span>CONCEPTO / CANT.</span>
                      <span>IMPORTE</span>
                    </div>
                    <div className="space-y-2 text-xs">
                      {generatedTicket.items.map((item, idx) => (
                        <div key={idx} className="flex justify-between items-center">
                          <div className="truncate max-w-[200px]">
                            <p className="font-bold text-slate-800 truncate">{item.name}</p>
                            <p className="text-[10px] text-slate-400 font-medium">
                              {item.quantity} x ${item.price.toFixed(2)}
                              {item.giftQuantity ? ` (${item.quantity - item.giftQuantity} Cobra.)` : ''}
                            </p>
                          </div>
                          <span className="font-bold text-slate-950 shrink-0">
                            ${(((item.quantity || 0) - (item.giftQuantity || 0)) * item.price).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-3 space-y-1">
                    <div className="flex justify-between font-black text-slate-950 text-sm">
                      <span>TOTAL:</span>
                      <span>${generatedTicket.total.toFixed(2)} MXN</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Método de Pago:</span>
                      <span className="font-bold uppercase text-slate-800">{generatedTicket.payment_method}</span>
                    </div>
                  </div>

                  <div className="text-center font-bold text-[9px] text-slate-400 uppercase pt-4 border-t border-dashed border-slate-100">
                    --- ¡Gracias por su preferencia! ---
                  </div>
                </div>

                {/* Control de Adeudos (Cuentas por cobrar) */}
                {!isPickupOrder && generatedTicket.payment_method !== 'Obsequio / Regalo' && (
                  <div className="mx-6 my-4 p-4 bg-slate-50 border border-slate-200 rounded-2xl text-left space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[10px] font-black text-slate-800 uppercase tracking-wide">¿A Adeudo? (Cuentas por Cobrar)</p>
                        <p className="text-[9px] text-slate-400 font-bold uppercase">Marcar si el cliente queda a deber ("se debe")</p>
                      </div>
                      <input 
                        type="checkbox"
                        checked={posIsDebt}
                        onChange={(e) => {
                          setPosIsDebt(e.target.checked);
                          if (e.target.checked) {
                            setPosAmountPaidToday(0);
                          }
                        }}
                        className="w-4 h-4 text-sky-500 accent-sky-500 rounded border-slate-300 focus:ring-sky-500 cursor-pointer h-[44px]"
                      />
                    </div>

                    {posIsDebt && (
                      <motion.div 
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        className="space-y-2 pt-2 border-t border-slate-200"
                      >
                        <div className="flex justify-between items-center text-xs">
                          <label className="text-[9px] font-black text-slate-500 uppercase">Monto Cobrado Hoy ($):</label>
                          <input 
                            type="number"
                            min="0"
                            max={generatedTicket.total}
                            step="0.01"
                            value={posAmountPaidToday}
                            onChange={(e) => setPosAmountPaidToday(Math.min(generatedTicket.total, parseFloat(e.target.value) || 0))}
                            className="w-24 p-1.5 bg-white border border-slate-200 rounded-lg font-black text-xs text-right focus:ring-2 focus:ring-sky-500 outline-none"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-[10px] font-black bg-amber-50 p-2 rounded-xl text-amber-800 border border-amber-100/50">
                          <div>
                            <span>COBROS HOY:</span>
                            <span className="block text-xs font-black">${posAmountPaidToday.toFixed(2)}</span>
                          </div>
                          <div className="text-right">
                            <span>PENDIENTE:</span>
                            <span className="block text-xs font-black text-rose-600">${(generatedTicket.total - posAmountPaidToday).toFixed(2)}</span>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </div>
                )}
              </div>

              {/* Action utilities */}
              <div className="p-4 bg-slate-50 border-t border-slate-150 flex flex-col gap-2 shrink-0">
                <button
                  onClick={handleSaveTransaction}
                  disabled={isSubmitting}
                  className="w-full py-3 bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-600 hover:to-indigo-600 text-white font-black uppercase text-xs tracking-wider rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20 active:scale-95 transition-all text-center disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="animate-spin text-white" size={16} />
                      <span>REGISTRANDO VENTA...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={16} />
                      <span>REGISTRAR VENTA</span>
                    </>
                  )}
                </button>

                <button
                  onClick={handleShareWhatsApp}
                  className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white font-black uppercase text-[10px] tracking-wider rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/10 active:scale-95 transition-all text-center"
                >
                  <Share2 size={14} strokeWidth={2.5} />
                  Compartir por WhatsApp
                </button>

                <button
                  onClick={() => setShowTicketModal(false)}
                  disabled={isSubmitting}
                  className="w-full py-2 text-slate-400 hover:text-slate-600 text-[10px] text-center uppercase tracking-widest font-black"
                >
                  Cerrar
                </button>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* FLOATING ACTION OVERLAY FOR IMMEDIATE COBROS AND CHECKOUT */}
      <AnimatePresence>
        {cart.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 55 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 55 }}
            className="fixed bottom-24 lg:bottom-12 left-4 right-4 lg:left-1/2 lg:-translate-x-1/2 lg:max-w-2xl z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-4 rounded-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.18)] dark:shadow-[0_-12px_40px_rgba(0,0,0,0.5)] border border-sky-500/40 flex items-center justify-between gap-4 select-none"
          >
            <div className="flex flex-col min-w-0">
              <p className="text-[10px] font-black uppercase text-sky-500 tracking-wider">Total del Ticket</p>
              <div className="text-2xl font-black text-slate-800 dark:text-white flex items-center leading-none mt-1">
                <span className="text-sm font-black text-sky-500 mr-0.5">$</span>
                {getCartTotal().toFixed(2)}
                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-bold uppercase ml-2.5 truncate max-w-[120px]">
                  ({cart.reduce((acc, x) => acc + x.quantity, 0)} {cart.reduce((acc, x) => acc + x.quantity, 0) === 1 ? 'prod.' : 'prods.'})
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={clearCart}
                className="w-12 h-12 bg-slate-100 dark:bg-slate-800 hover:bg-rose-500 hover:text-white rounded-2xl flex items-center justify-center text-slate-500 transition-all active:scale-95"
                title="Vaciar ticket"
              >
                <Trash2 size={20} />
              </button>

              <button
                onClick={handleCheckout}
                className="px-6 h-12 bg-gradient-to-r from-sky-500 to-indigo-500 hover:from-sky-600 hover:to-indigo-600 text-white font-black text-xs uppercase tracking-widest rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20 active:scale-95 transition-all text-center"
              >
                <Check size={16} strokeWidth={3} />
                <span>GENERAR TICKET</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL COBRAR / ABONAR ADEUDOS INLINE EN POS */}
      <AnimatePresence>
        {showPOSDebtModal && selectedCustomer && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowPOSDebtModal(false)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />

            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 15 }}
              className="relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-w-md w-full rounded-3xl overflow-hidden shadow-2xl flex flex-col z-50 p-6 text-slate-800 dark:text-white"
            >
              <div className="flex justify-between items-center pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="font-extrabold text-base text-slate-950 dark:text-white uppercase tracking-tight">COBRAR / ABONAR ADEUDO</h3>
                  <p className="text-[10px] text-slate-400 font-bold uppercase mt-0.5">{selectedCustomer.name}</p>
                </div>
                <button
                  onClick={() => setShowPOSDebtModal(false)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="py-4 space-y-4">
                {/* Total debt info */}
                <div className="bg-rose-50 dark:bg-rose-950/20 p-4 rounded-2xl border border-rose-100 dark:border-rose-900/30 flex justify-between items-center">
                  <div>
                    <span className="text-[10px] font-black text-rose-800 dark:text-rose-400 uppercase tracking-wide block">Deuda Total Activa:</span>
                    <span className="text-xs font-bold text-slate-500">Acumulado de notas pendientes</span>
                  </div>
                  <span className="text-xl font-black text-rose-600 font-sans">
                    ${customerPendingDebts.reduce((acc, o) => acc + (Number(o.total_price) || 0), 0).toFixed(2)}
                  </span>
                </div>

                {/* Input for payment amount */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Monto a Abonar o Pagar ($):</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-black text-sm">$</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={customerPendingDebts.reduce((acc, o) => acc + (Number(o.total_price) || 0), 0)}
                      value={posDebtPaymentAmount}
                      onChange={(e) => setPosDebtPaymentAmount(Math.min(customerPendingDebts.reduce((acc, o) => acc + (Number(o.total_price) || 0), 0), Math.max(0, parseFloat(e.target.value) || 0)))}
                      className="w-full pl-8 pr-16 py-3 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-transparent text-slate-900 dark:text-white font-black text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setPosDebtPaymentAmount(customerPendingDebts.reduce((acc, o) => acc + (Number(o.total_price) || 0), 0))}
                      className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-sky-500 hover:text-white rounded-lg text-[9px] font-black uppercase tracking-wide text-slate-500 transition-colors"
                    >
                      MAX
                    </button>
                  </div>
                </div>

                {/* Method selector */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Método de Recaudación:</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'cash', label: 'Efectivo', icon: DollarSign },
                      { id: 'transfer', label: 'Transfer.', icon: Share2 },
                      { id: 'card', label: 'Tarjeta', icon: CreditCard }
                    ].map((m) => {
                      const Icon = m.icon;
                      const active = posDebtPaymentMethod === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setPosDebtPaymentMethod(m.id as any)}
                          className={`py-2 px-1 rounded-xl flex flex-col items-center gap-1 border-2 transition-all ${
                            active
                              ? 'bg-sky-500 border-sky-500 text-white font-black'
                              : 'bg-slate-50 dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-800 hover:border-sky-300'
                          }`}
                        >
                          <Icon size={14} />
                          <span className="text-[9px] uppercase font-bold tracking-tight">{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Breakdown summary */}
                <div className="grid grid-cols-2 gap-2 text-[10px] font-black bg-slate-50 dark:bg-slate-950 p-3 rounded-2xl border border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="text-emerald-600 block">ABONA HOY:</span>
                    <span className="text-sm font-black text-slate-800 dark:text-white">${posDebtPaymentAmount.toFixed(2)}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-rose-600 block">SALDO RESTANTE:</span>
                    <span className="text-sm font-black text-rose-600">
                      ${Math.max(0, customerPendingDebts.reduce((acc, o) => acc + (Number(o.total_price) || 0), 0) - posDebtPaymentAmount).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 mt-4">
                <button
                  type="button"
                  onClick={() => setShowPOSDebtModal(false)}
                  className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-black text-xs uppercase tracking-widest rounded-2xl transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isProcessingPOSDebt || posDebtPaymentAmount <= 0}
                  onClick={handleApplyPOSDebtPayment}
                  className="flex-1 py-3 bg-gradient-to-r from-sky-500 to-indigo-500 text-white font-black text-xs uppercase tracking-widest rounded-2xl transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isProcessingPOSDebt ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Check size={16} strokeWidth={3} />
                  )}
                  <span>Registrar Pago</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* DRIVER TRIP CLOSURE MODAL (LIQUIDACIÓN POR RUTA) */}
        {showCloseTripModal && (() => {
          const trips = activeAttendance ? parseJsonFields(activeAttendance.last_location)?.trips || [] : [];
          const activeTrip = trips.find((t: any) => t.status === 'active');
          if (!activeTrip) return null;

          return (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
              {/* Modal backdrop */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowCloseTripModal(false)}
                className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
              />

              {/* Modal panel */}
              <motion.div
                initial={{ scale: 0.9, opacity: 0, y: 15 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 15 }}
                className="relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-w-md w-full rounded-[32px] overflow-hidden shadow-2xl p-6 flex flex-col z-50 text-slate-800 dark:text-white max-h-[95vh]"
              >
                {/* Header */}
                <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="p-2 bg-sky-50 dark:bg-sky-950/30 rounded-xl text-sky-500">
                      <Truck size={20} />
                    </span>
                    <div>
                      <h3 className="font-extrabold text-sm text-slate-950 dark:text-white uppercase tracking-tight">Liquidar Viaje y Cerrar Caja</h3>
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Viaje #{activeTrip.trip_number} (En Ruta)</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowCloseTripModal(false)}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg transition-colors"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Form fields */}
                <div className="py-4 space-y-4 overflow-y-auto pr-1 flex-1">
                  <div className="p-3 bg-sky-50/50 dark:bg-sky-950/20 rounded-2xl border border-sky-100/30">
                    <p className="text-[10px] font-bold text-sky-600 uppercase tracking-widest mb-1.5">📦 Resumen de Carga del Viaje:</p>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-slate-400 font-bold block uppercase text-[8px]">Garrafones Cargados:</span>
                        <strong className="text-slate-700 dark:text-slate-200">{activeTrip.loaded_qty} g.</strong>
                      </div>
                      {activeTrip.loaded_qty_pequeno > 0 && (
                        <div>
                          <span className="text-slate-400 font-bold block uppercase text-[8px]">Pequeños Cargados:</span>
                          <strong className="text-slate-700 dark:text-slate-200">{activeTrip.loaded_qty_pequeno} g.</strong>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Regular Jugs inputs */}
                  <div className="space-y-3.5">
                    <h4 className="text-[9px] font-black uppercase tracking-widest text-slate-400">Garrafones Grandes (Rosas/Azules/Color):</h4>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[9px] font-black uppercase text-slate-400 block">Grandes Llenos Devueltos</label>
                        <input
                          type="number"
                          min="0"
                          max={activeTrip.loaded_qty}
                          value={closeTripUnsold}
                          onChange={(e) => setCloseTripUnsold(Math.min(activeTrip.loaded_qty, Math.max(0, parseInt(e.target.value) || 0)))}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 p-3 rounded-xl text-sm font-black text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                        />
                        <span className="text-[7.5px] text-slate-400 uppercase">Máx: {activeTrip.loaded_qty} g.</span>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] font-black uppercase text-slate-400 block">Envases Vacíos Devueltos</label>
                        <input
                          type="number"
                          min="0"
                          value={closeTripEmpty}
                          onChange={(e) => setCloseTripEmpty(Math.max(0, parseInt(e.target.value) || 0))}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 p-3 rounded-xl text-sm font-black text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Pequenos inputs - always show */}
                  {true && (
                    <div className="space-y-3.5 border-t border-slate-100 dark:border-slate-800 pt-3">
                      <h4 className="text-[9px] font-black uppercase tracking-widest text-slate-400">Garrafones Pequeños:</h4>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[9px] font-black uppercase text-slate-400 block">Pequeños Llenos Devueltos</label>
                          <input
                            type="number"
                            min="0"
                            max={activeTrip.loaded_qty_pequeno || 0}
                            value={closeTripUnsoldPequeno}
                            onChange={(e) => setCloseTripUnsoldPequeno(Math.min(activeTrip.loaded_qty_pequeno || 0, Math.max(0, parseInt(e.target.value) || 0)))}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 p-3 rounded-xl text-sm font-black text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                          />
                          <span className="text-[7.5px] text-slate-400 uppercase">Máx: {activeTrip.loaded_qty_pequeno || 0} g.</span>
                        </div>
                        <div className="space-y-1">
                          <label className="text-[9px] font-black uppercase text-slate-400 block">Vacíos Pequeños Devueltos</label>
                          <input
                            type="number"
                            min="0"
                            value={closeTripEmptyPequeno}
                            onChange={(e) => setCloseTripEmptyPequeno(Math.max(0, parseInt(e.target.value) || 0))}
                            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 p-3 rounded-xl text-sm font-black text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Calculated breakdown summary */}
                  <div className="grid grid-cols-2 gap-2 text-[10px] font-black bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-100 dark:border-slate-800">
                    <div>
                      <span className="text-emerald-600 block uppercase">Grandes Vendidos:</span>
                      <span className="text-sm font-black text-slate-800 dark:text-white">{Math.max(0, activeTrip.loaded_qty - Number(closeTripUnsold))} g.</span>
                    </div>
                    <div>
                      <span className="text-sky-600 block uppercase">Pequeños Vendidos:</span>
                      <span className="text-sm font-black text-sky-600">{Math.max(0, (activeTrip.loaded_qty_pequeno || 0) - Number(closeTripUnsoldPequeno))} g.</span>
                    </div>
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="flex gap-3 mt-4 shrink-0 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowCloseTripModal(false)}
                    className="flex-1 py-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-black text-xs uppercase tracking-widest rounded-2xl transition-all"
                  >
                    Regresar
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseActiveTrip}
                    className="flex-1 py-3 bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-xs uppercase tracking-widest rounded-2xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-orange-500/10 active:scale-95"
                  >
                    <CheckCircle2 size={16} />
                    <span>Cerrar Ruta</span>
                  </button>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

    </div>
  );
}
