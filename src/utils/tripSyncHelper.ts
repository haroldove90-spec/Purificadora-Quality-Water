import { supabase } from '../lib/supabaseClient';
import { namesMatch, getLocalDateString } from './nameHelper';

const parseJsonFields = (field: any): any => {
  if (!field) return {};
  if (typeof field === 'string') {
    try {
      return JSON.parse(field);
    } catch (_) {
      return {};
    }
  }
  return field;
};

/**
 * Extrae la cantidad de garrafones regulares (20L) y pequeños (10L/11L)
 * a partir del texto `items` de un pedido preasignado.
 */
export const parseJugsFromOrderItems = (itemsStr: string): { regular: number; small: number } => {
  if (!itemsStr) return { regular: 0, small: 0 };
  // Limpiar etiquetas entre corchetes para no confundir números de ruta o fechas con cantidades
  const cleaned = itemsStr.replace(/\[[^\]]*\]/g, '').trim();
  if (!cleaned) return { regular: 0, small: 0 };

  let regular = 0;
  let small = 0;

  const segments = cleaned.split(/,|;|\+| y /i).map(s => s.trim()).filter(Boolean);
  for (const seg of segments) {
    const lower = seg.toLowerCase();
    // Ignorar líneas que claramente no son garrafones de reparto (ej. tapas, envases sueltos sin garrafón? No, envase nuevo sí ocupa espacio)
    const qtyMatch = seg.match(/(\d+)\s*(?:x|garraf|llenado|recarga|envase|botell|azul|rosa|color|peque|chico|10l|11l|20l)/i)
      || seg.match(/^(\d+)\b/);
    const qty = qtyMatch ? parseInt(qtyMatch[1], 10) : 0;
    if (qty <= 0) continue;

    if (lower.includes('peque') || lower.includes('chico') || lower.includes('10l') || lower.includes('11l')) {
      small += qty;
    } else {
      regular += qty;
    }
  }

  return { regular, small };
};

/**
 * Actualiza el inventario del viaje activo de un repartidor en `daily_attendance.last_location`
 * manteniendo sincronizados tanto `trips` en raíz como `driver_session.trips`.
 */
export const updateDriverTripInventory = async (
  driverName: string | null | undefined,
  regularQty: number,
  smallQty: number,
  isBorrowed: boolean = false
): Promise<boolean> => {
  if (!driverName) return false;
  const cleanName = driverName.trim();
  if (
    !cleanName ||
    namesMatch(cleanName, 'Mostrador') ||
    namesMatch(cleanName, 'Planta') ||
    namesMatch(cleanName, 'Administrador')
  ) {
    return false;
  }

  const reg = Math.max(0, Number(regularQty) || 0);
  const sml = Math.max(0, Number(smallQty) || 0);
  if (reg === 0 && sml === 0) return false;

  const today = getLocalDateString();
  try {
    const { data: todayAtt } = await supabase
      .from('daily_attendance')
      .select('*')
      .eq('work_date', today);

    const existing = (todayAtt || []).find(a => namesMatch(a.user_name, cleanName));
    if (!existing) return false;

    const lastLoc = parseJsonFields(existing.last_location);
    const sourceTrips =
      Array.isArray(lastLoc.trips) && lastLoc.trips.length > 0
        ? lastLoc.trips
        : Array.isArray(lastLoc.driver_session?.trips)
          ? lastLoc.driver_session.trips
          : [];

    const trips = sourceTrips.map((t: any) => ({ ...t }));
    const activeTrip = trips.find((t: any) => t.status === 'active');

    if (activeTrip) {
      if (isBorrowed) {
        activeTrip.borrowed_qty = (Number(activeTrip.borrowed_qty) || 0) + reg + sml;
        activeTrip.borrowed_qty_regular = (Number(activeTrip.borrowed_qty_regular) || 0) + reg;
        activeTrip.borrowed_qty_pequeno = (Number(activeTrip.borrowed_qty_pequeno) || 0) + sml;
      } else {
        activeTrip.sold_qty = (Number(activeTrip.sold_qty) || 0) + reg;
        activeTrip.sold_qty_pequeno = (Number(activeTrip.sold_qty_pequeno) || 0) + sml;
      }
    } else {
      trips.push({
        id: 'T-' + Math.floor(10000 + Math.random() * 90000),
        trip_number: trips.length + 1,
        loaded_qty: reg + sml,
        loaded_qty_rosa: 0,
        loaded_qty_azul: reg,
        loaded_qty_color: 0,
        loaded_qty_pequeno: sml,
        loaded_qty_lavar: 0,
        returned_unsold_qty: 0,
        returned_empty_qty: 0,
        sold_qty: isBorrowed ? 0 : reg,
        sold_qty_pequeno: isBorrowed ? 0 : sml,
        borrowed_qty: isBorrowed ? reg + sml : 0,
        borrowed_qty_regular: isBorrowed ? reg : 0,
        borrowed_qty_pequeno: isBorrowed ? sml : 0,
        collected_empty_qty: 0,
        collected_empty_qty_pequeno: 0,
        status: 'active',
        started_at: new Date().toISOString()
      });
    }

    const updatedLoc: any = {
      ...lastLoc,
      trips
    };
    if (lastLoc.driver_session) {
      updatedLoc.driver_session = {
        ...lastLoc.driver_session,
        trips
      };
    }

    const { error } = await supabase
      .from('daily_attendance')
      .update({ last_location: updatedLoc })
      .eq('id', existing.id);

    return !error;
  } catch (err) {
    console.warn('Error sincronizando inventario del viaje del repartidor:', err);
    return false;
  }
};

/**
 * Mutex global para evitar que POS.tsx y SmartSupabaseButton.tsx sincronicen
 * simultáneamente la cola offline y dupliquen registros en Supabase.
 */
export const acquireOfflineSyncLock = (): boolean => {
  if (typeof window === 'undefined') return true;
  if ((window as any).__qwOfflineSyncLock) return false;
  (window as any).__qwOfflineSyncLock = true;
  return true;
};

export const releaseOfflineSyncLock = (): void => {
  if (typeof window === 'undefined') return;
  (window as any).__qwOfflineSyncLock = false;
};
