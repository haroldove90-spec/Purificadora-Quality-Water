
import { supabase } from '../lib/supabaseClient';
import { Order } from '../lib/types.supabase';
import { openExternalLink } from '../utils/appDialogs';

/**
 * handleCompleteDelivery
 * Actualiza el estado del pedido y genera el mensaje para el ticket de WhatsApp.
 */
export async function handleCompleteDelivery(
  orderId: string, 
  customItems?: string, 
  customTotalPrice?: number, 
  customStatus?: string,
  extraFields?: Record<string, any>
) {
  try {
    const updateBody: any = {
      status: customStatus || 'delivered',
      ...(extraFields || {})
    };
    if (customItems !== undefined) {
      updateBody.items = customItems;
    }
    if (customTotalPrice !== undefined) {
      updateBody.total_price = customTotalPrice;
    }

    // 1. Actualizar estado en Supabase con auto-recuperación ante columnas faltantes
    let data: any = null;
    let error: any = null;

    const res = await supabase
      .from('orders')
      .update(updateBody)
      .eq('id', orderId)
      .select()
      .maybeSingle();

    data = res.data;
    error = res.error;

    // Si falló por columnas que no existen en orders (ej. is_borrowed, borrowed_jugs_count, payment_method)
    if (error) {
      console.warn('Fallback en update de orden por esquema:', error.message);
      const safeBody: any = {
        status: updateBody.status
      };
      if (updateBody.items !== undefined) safeBody.items = updateBody.items;
      if (updateBody.total_price !== undefined) safeBody.total_price = updateBody.total_price;

      const fallbackRes = await supabase
        .from('orders')
        .update(safeBody)
        .eq('id', orderId)
        .select()
        .maybeSingle();

      data = fallbackRes.data;
      error = fallbackRes.error;
    }

    if (error) throw error;

    const order = (data || { id: orderId, customer_name: 'Cliente', total_price: updateBody.total_price || 0, items: updateBody.items || '' }) as Order;

    // 2. Notificar a Admin y Planta que la venta/entrega se completó
    try {
      await supabase.from('notifications_log').insert([
        {
          title: 'Venta Completada (Ruta)',
          message: `${order.customer_name} recibió su pedido. Total: $${order.total_price.toFixed(2)}`,
          type: 'sale',
          user_role: 'admin'
        },
        {
          title: 'Venta Completada (Ruta)',
          message: `${order.customer_name} recibió su pedido. Total: $${order.total_price.toFixed(2)}`,
          type: 'sale',
          user_role: 'operator'
        }
      ]);
    } catch (notifError) {
      console.warn('Error sending delivery notifications:', notifError);
    }

    // 3. Generar texto para el Ticket Digital de WhatsApp
    const ticketText = `
*✅ TICKET DIGITAL - QUALITY WATER*
----------------------------------
*Folio:* ${order.id.slice(0, 8)}
*Fecha:* ${new Date().toLocaleDateString()}
*Cliente:* ${order.customer_name}
*Producto:* ${order.items}
*Total:* $${order.total_price.toFixed(2)}
----------------------------------
*¡Gracias por su preferencia!*
Purificadora Quality Water
    `.trim();

    return {
      success: true,
      ticketText,
      order
    };
  } catch (error: any) {
    console.error('Error al completar pedido:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * openWhatsAppTicket
 * Abre WhatsApp con el mensaje pre-llenado para el cliente
 */
export function openWhatsAppTicket(phone: string | undefined, message: string) {
  if (!phone) return;
  const cleanPhone = phone.replace(/\D/g, '');
  const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
  openExternalLink(url);
}
