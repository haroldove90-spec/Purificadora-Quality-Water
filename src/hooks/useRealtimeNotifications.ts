
import { useEffect, useState, useRef } from 'react';
import { supabase } from '../lib/supabaseClient';
import { Order, AppNotification } from '../lib/types.supabase';

const getSessionInfo = () => {
  try {
    const saved = localStorage.getItem('qw_session');
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (_) {}
  return null;
};

export function useRealtimeNotifications(userRole: string | null) {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [latestOrder, setLatestOrder] = useState<Order | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState<any[]>([]); 
  const [staffStatus, setStaffStatus] = useState<Record<string, any>>({}); // { user_id: { name, role, last_event, time } }
  const shownIdsRef = useRef<Set<string>>(new Set());

  const playNotificationSound = () => {
    console.log('--- REPRODUCIENDO NOTIFICACIÓN EXTRAMÁXIMA Y PIERCING (SAWTOOTH DUAL LAYER) ---');
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      
      if (ctx.state === 'suspended') {
        ctx.resume();
      }

      const playBeep = (freq: number, startDelay: number, duration: number, type: 'sine' | 'square' | 'triangle' | 'sawtooth' = 'sine', volume = 0.5) => {
        const now = ctx.currentTime + startDelay;
        const osc = ctx.createOscillator();
        const subOsc = ctx.createOscillator(); // Subharmonic body layer to make sound heavy
        const gainNode = ctx.createGain();
        
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + duration);

        subOsc.type = 'triangle';
        subOsc.frequency.setValueAtTime(freq / 2, now);
        subOsc.frequency.exponentialRampToValueAtTime((freq / 2) * 1.25, now + duration);
        
        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(volume, now + 0.012); // Instant acoustic attack
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + duration); // Resonated decay
        
        osc.connect(gainNode);
        subOsc.connect(gainNode);
        gainNode.connect(ctx.destination);
        
        osc.start(now);
        subOsc.start(now);
        osc.stop(now + duration);
        subOsc.stop(now + duration);
      };

      // Dual piercing sweeps: Group 1 (Do-Mi major) + Group 2 (Sol-Si) with extreme high gains
      playBeep(880.00, 0.0, 0.25, 'sawtooth', 0.95);  // Energetic lead pitch
      playBeep(1109.73, 0.05, 0.28, 'triangle', 0.95); // Bright secondary chime
      
      playBeep(1318.51, 0.25, 0.35, 'sawtooth', 1.0);  // High scale climax
      playBeep(1661.22, 0.30, 0.40, 'triangle', 1.0);  // Golden high frequency
      
    } catch (err) {
      console.warn('Web Audio synthesis failed, falling back:', err);
    }
  };

  useEffect(() => {
    // Prime the audio system on first user click or touch.
    // This unlocks browser autoplay permissions beforehand so that real-time notifications ring immediately.
    const primeAudio = () => {
      try {
        const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContext) {
          const tempCtx = new AudioContext();
          if (tempCtx.state === 'suspended') {
            tempCtx.resume();
          }
        }
      } catch (_) {}
      document.removeEventListener('click', primeAudio);
      document.removeEventListener('touchstart', primeAudio);
    };

    document.addEventListener('click', primeAudio);
    document.addEventListener('touchstart', primeAudio);

    return () => {
      document.removeEventListener('click', primeAudio);
      document.removeEventListener('touchstart', primeAudio);
    };
  }, []);

  const addToast = (toast: any) => {
    const id = Math.random().toString(36).slice(2, 11);
    setToasts(prev => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 5000);
  };

  const getDriverChannelRoles = () => {
    const sessionInfo = getSessionInfo();
    const roles = new Set<string>(['driver']);
    if (sessionInfo?.user_id) roles.add(`driver_${sessionInfo.user_id}`);
    if (sessionInfo?.employee_id) roles.add(`driver_${sessionInfo.employee_id}`);
    return Array.from(roles);
  };

  const fetchNotificationLogs = async (triggerAlerts = false) => {
    try {
      const twentyFourHoursAgo = new Date();
      twentyFourHoursAgo.setHours(twentyFourHoursAgo.getHours() - 24);
      
      let query = supabase
        .from('notifications_log')
        .select('*')
        .neq('type', 'driver_permissions_config')
        .gte('created_at', twentyFourHoursAgo.toISOString())
        .order('created_at', { ascending: false });

      // Filtrar por rol si no es admin
      if (userRole !== 'admin') {
        if (userRole === 'driver') {
          query = query.in('user_role', getDriverChannelRoles());
        } else if (userRole) {
          query = query.eq('user_role', userRole);
        }
      }

      const { data, error } = await query.limit(50);
      if (error) throw error;
      
      if (data) {
        const formatted: AppNotification[] = data
          .filter(log => log.type !== 'driver_permissions_config')
          .map(log => ({
          id: log.id,
          title: log.title,
          message: log.message,
          type: log.type as any,
          read: log.is_read,
          created_at: log.created_at
        }));

        // Si se solicita alertar, mostramos toasts para notificaciones unread nuevas
        if (triggerAlerts) {
          formatted.forEach(notif => {
            if (!notif.read && !shownIdsRef.current.has(notif.id)) {
              shownIdsRef.current.add(notif.id);
              
              // Solo alertar si ocurrió hace menos de 45 segundos para evitar floods
              const ageMs = Date.now() - new Date(notif.created_at).getTime();
              if (ageMs < 45000) {
                addToast({
                  title: notif.title,
                  message: notif.message,
                  type: notif.type
                });
                playNotificationSound();
              }
            }
          });
        } else {
          // En consultas normales, agregar a mostrados para evitar repetir alertas
          formatted.forEach(notif => {
            shownIdsRef.current.add(notif.id);
          });
        }

        setNotifications(formatted);
        
        const count = formatted.filter(n => !n.read).length;
        setUnreadCount(count);
      }
    } catch (err: any) {
      console.warn('Fallo silencioso al recuperar notificaciones (posible problema de red):', err.message || err);
    }
  };

  const markAllAsRead = async () => {
    const twentyFourHoursAgo = new Date();
    twentyFourHoursAgo.setHours(twentyFourHoursAgo.getHours() - 24);
    
    try {
      console.log('Marking notifications from last 24h as read for current role...');
      let query = supabase
        .from('notifications_log')
        .update({ is_read: true })
        .eq('is_read', false)
        .neq('type', 'driver_permissions_config')
        .gte('created_at', twentyFourHoursAgo.toISOString());

      if (userRole !== 'admin') {
        if (userRole === 'driver') {
          query = query.in('user_role', getDriverChannelRoles());
        } else if (userRole) {
          query = query.eq('user_role', userRole);
        }
      }

      const { error } = await query;

      if (error) {
        console.error('Persistence Error (markAllAsRead):', error);
        return;
      }

      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
      setUnreadCount(0);
      console.log('Successfully marked all as read in DB and local state');
    } catch (err) {
      console.error('Critical failure in markAllAsRead:', err);
    }
  };

  useEffect(() => {
    if (!userRole) return;

    // Carga inicial sin disparar alertas repetidas
    fetchNotificationLogs(false);

    // Refuerzo de sincronización proactiva periódica (polling cada 8 segundos de respaldo)
    const backupInterval = setInterval(() => {
      fetchNotificationLogs(true);
    }, 8000);

    const psqlChannel = supabase.channel(`notifs_psql_${Math.random().toString(36).slice(2, 10)}`);

    psqlChannel
      // 1. Escuchar Historial de Notificaciones (Tablas directas)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications_log' }, (payload) => {
        const newLog = payload.new;
        if (newLog?.type === 'driver_permissions_config') return;
        
        // Filtrar por rol
        // Si no es admin y el rol no coincide, ignorar
        if (userRole !== 'admin') {
          if (userRole === 'driver') {
            if (!getDriverChannelRoles().includes(newLog.user_role)) {
              return;
            }
          } else if (newLog.user_role !== userRole) {
            return;
          }
        }

        // Registrar inmediatamente en mostrados
        shownIdsRef.current.add(newLog.id);

        // Formatear para el estado local
        const formatted: AppNotification = {
          id: newLog.id,
          title: newLog.title,
          message: newLog.message,
          type: newLog.type as any,
          read: newLog.is_read,
          created_at: newLog.created_at
        };

        setNotifications(prev => [formatted, ...prev]);
        if (!formatted.read) {
          setUnreadCount(prev => prev + 1);
        }
        playNotificationSound();

        // Native Browser Notification (Using global Window.Notification)
        if (typeof window !== 'undefined' && "Notification" in window && window.Notification.permission === "granted") {
          new window.Notification(formatted.title, {
            body: formatted.message,
            icon: '/favicon.ico'
          });
        }

        addToast({
          title: formatted.title,
          message: formatted.message,
          type: formatted.type
        });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notifications_log' }, (payload) => {
        const updatedLog = payload.new;
        if (updatedLog?.type === 'driver_permissions_config') return;
        
        // Si no es admin y el rol no coincide, ignorar
        if (userRole !== 'admin') {
          if (userRole === 'driver') {
            if (!getDriverChannelRoles().includes(updatedLog.user_role)) {
              return;
            }
          } else if (updatedLog.user_role !== userRole) {
            return;
          }
        }

        setNotifications(prev => {
          const oldIndex = prev.findIndex(n => n.id === updatedLog.id);
          if (oldIndex === -1) return prev;
          
          const oldNotif = prev[oldIndex];
          const newNotifs = [...prev];
          newNotifs[oldIndex] = {
            ...oldNotif,
            read: updatedLog.is_read
          };

          // Sincronizar contador de no leídos basándose en el nuevo estado
          const newCount = newNotifs.filter(n => !n.read).length;
          setUnreadCount(newCount);

          return newNotifs;
        });
      })
      .subscribe();

    // 2. Escuchar Broadcast de Asistencia en un canal separado (Staff Monitor)
    const broadcastChannel = supabase.channel(`staff_bcast_${Math.random().toString(36).slice(2, 10)}`);
    
    const sharedBroadcast = supabase.channel('asistencias_en_vivo');
    sharedBroadcast
      .on('broadcast', { event: 'attendance_event' }, (payload) => {
        const { usuario_id, nombre_empleado, rol_empleado, tipo_evento, timestamp } = payload.payload;
        setStaffStatus(prev => ({
          ...prev,
          [usuario_id]: {
            name: nombre_empleado,
            role: rol_empleado,
            last_event: tipo_evento,
            time: timestamp
          }
        }));
      })
      .subscribe();

    return () => {
      clearInterval(backupInterval);
      supabase.removeChannel(psqlChannel);
      supabase.removeChannel(sharedBroadcast);
    };
  }, [userRole]);

  const markAsRead = async (id: string) => {
    try {
      // 1. Actualizar estado local inmediatamente para UI responsiva
      setNotifications(prev => {
        const itemIndex = prev.findIndex(n => n.id === id);
        if (itemIndex === -1 || prev[itemIndex].read) return prev;
        
        const newNotifs = [...prev];
        newNotifs[itemIndex] = { ...newNotifs[itemIndex], read: true };
        setUnreadCount(newNotifs.filter(n => !n.read).length);
        return newNotifs;
      });

      // 2. Persistir en Base de Datos
      const { error, data } = await supabase
        .from('notifications_log')
        .update({ is_read: true })
        .eq('id', id)
        .select();

      if (error) {
        console.error('Supabase update error (markAsRead):', error);
        // Podríamos revertir el estado local aquí si el error es crítico
      } else {
        console.log(`Notification ${id} marked as read in DB:`, data);
      }
    } catch (err) {
      console.error('Unexpected error in markAsRead:', err);
    }
  };

  const deleteNotifications = async (ids: string[]) => {
    try {
      // 1. Update local state
      setNotifications(prev => {
        const remaining = prev.filter(n => !ids.includes(n.id));
        setUnreadCount(remaining.filter(n => !n.read).length);
        return remaining;
      });

      // 2. Persistir en Base de Datos
      const { error } = await supabase
        .from('notifications_log')
        .delete()
        .in('id', ids);

      if (error) {
        console.error('Supabase delete error (deleteNotifications):', error);
      }
    } catch (err) {
      console.error('Unexpected error in deleteNotifications:', err);
    }
  };

  const clearUnread = () => setUnreadCount(0);

  return { 
    notifications, 
    latestOrder, 
    unreadCount, 
    toasts, 
    staffStatus,
    markAsRead, 
    markAllAsRead,
    deleteNotifications,
    clearUnread, 
    fetchNotificationLogs 
  };
}
